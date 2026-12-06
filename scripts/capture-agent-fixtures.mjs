import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FIXTURES_DIR = path.join("packages", "adapter-cursor", "fixtures");

const API_KEY_ASSIGNMENT = "CURSOR_API_KEY" + "=";

/**
 * @param {string} dir
 */
function writeReadFixtureProject(dir) {
  fs.writeFileSync(path.join(dir, "note.txt"), "hello fixture\n");
}

/**
 * @param {string} dir
 */
function writeEditFixtureProject(dir) {
  fs.writeFileSync(path.join(dir, "hello.txt"), "todo\n");
  fs.writeFileSync(
    path.join(dir, "hello.test.mjs"),
    [
      'import assert from "node:assert/strict";',
      'import fs from "node:fs";',
      'const text = fs.readFileSync(new URL("./hello.txt", import.meta.url), "utf8");',
      'assert.equal(text.trim(), "ok");',
      "",
    ].join("\n"),
  );
}

/** @type {{ file: string, partial: boolean, maxTurns: number, prompt: string, failure: boolean, setup: (dir: string) => void }[]} */
export const CAPTURE_SCENARIOS = [
  {
    file: "read.no-partial.jsonl",
    partial: false,
    maxTurns: 4,
    failure: false,
    prompt:
      "Read note.txt and quote its exact contents. Do not edit files, do not run shell commands, and do not search the web.",
    setup: writeReadFixtureProject,
  },
  {
    file: "read.partial.jsonl",
    partial: true,
    maxTurns: 4,
    failure: false,
    prompt:
      "Read note.txt and quote its exact contents. Do not edit files, do not run shell commands, and do not search the web.",
    setup: writeReadFixtureProject,
  },
  {
    file: "edit-test.no-partial.jsonl",
    partial: false,
    maxTurns: 8,
    failure: false,
    prompt:
      "Update hello.txt so its entire contents are the word ok followed by a newline, then run node --test hello.test.mjs. Do not search the web. Stop when the test passes.",
    setup: writeEditFixtureProject,
  },
  {
    file: "subagent.no-partial.jsonl",
    partial: false,
    maxTurns: 6,
    failure: false,
    prompt:
      "Delegate to one subagent using the Task tool. The subagent's only job is to read note.txt and return its exact contents. Do not read the file yourself. Wait until the subagent finishes, then quote the contents.",
    setup: writeReadFixtureProject,
  },
  {
    file: "failed.no-partial.jsonl",
    partial: false,
    maxTurns: 1,
    failure: true,
    prompt: "Use a tool to list the files in this directory before answering.",
    setup: () => {},
  },
];

/**
 * @param {string} text
 * @param {{ cwd?: string, home?: string, username?: string }} scope
 * @returns {string}
 */
export function redactFixtureText(text, scope) {
  let out = text;
  const cwd = scope.cwd?.replace(/\/+$/, "");
  if (cwd) {
    out = out.split(cwd).join(".");
  }
  if (scope.home) {
    out = out.split(scope.home).join("<home>");
  }
  out = out.replace(/\/Users\/[^/\s"\\]+/g, "<home>");
  if (scope.username && scope.username.length >= 3) {
    out = out.split(scope.username).join("<user>");
  }
  out = out.replace(/\/private\/tmp\/[^\s"\\]+/g, "<tmp>");
  out = out.replace(/\/var\/folders\/[^\s"\\]+/g, "<tmp>");
  out = out.replace(/sk-[A-Za-z0-9][A-Za-z0-9_-]{6,}/g, "<redacted-token>");
  out = out.split(API_KEY_ASSIGNMENT).join("<redacted-api-key>");
  return out;
}

/**
 * stream-json omits the terminal result event when the CLI aborts at --max-turns.
 * `--output-format json` reports that abort as result/error. Mark the stand-in line.
 * @param {string} text
 * @returns {string}
 */
export function ensureFailureResult(text) {
  const lines = text.split(/\n/).filter((line) => line.length > 0);
  const parsed = lines.map((line) => JSON.parse(line));
  if (parsed.some((event) => event.type === "result")) {
    return `${lines.join("\n")}\n`;
  }

  const session = parsed.find((event) => typeof event.session_id === "string");
  lines.push(
    JSON.stringify({
      type: "result",
      subtype: "error",
      is_error: true,
      stopReason: "max_turn_requests",
      result: "max turns reached",
      session_id:
        session && typeof session.session_id === "string"
          ? session.session_id
          : "session",
      syntheticFallback: true,
    }),
  );
  return `${lines.join("\n")}\n`;
}

/**
 * @param {string} raw
 * @param {{ failure?: boolean }} options
 * @returns {string}
 */
export function redactCapturedStream(raw, options = {}) {
  const lines = raw.split(/\n/).filter((line) => line.length > 0);
  if (lines.length === 0) {
    throw new Error("capture produced no JSONL lines");
  }
  const first = JSON.parse(lines[0]);
  const cwd = typeof first.cwd === "string" ? first.cwd : undefined;
  const prepared = options.failure ? ensureFailureResult(raw) : raw;
  const redacted = redactFixtureText(prepared, {
    cwd,
    home: os.homedir(),
    username: os.userInfo().username,
  });
  return redacted.endsWith("\n") ? redacted : `${redacted}\n`;
}

/**
 * @param {(typeof CAPTURE_SCENARIOS)[number]} scenario
 * @param {string} outPath
 */
export function captureScenario(scenario, outPath) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "elos-fixture-"));
  scenario.setup(dir);
  /** @type {string[]} */
  const args = [
    "-p",
    "--output-format",
    "stream-json",
    "--always-approve",
    "--max-turns",
    String(scenario.maxTurns),
    "--no-memory",
    "--disable-web-search",
    "--cwd",
    dir,
    "--verbatim",
    scenario.prompt,
  ];
  if (scenario.partial) {
    args.splice(3, 0, "--include-partial-messages");
  }

  const result = spawnSync("cursor-agent", args, {
    encoding: "utf8",
    cwd: dir,
  });
  if (!scenario.failure && result.status !== 0) {
    throw new Error(
      `cursor-agent exited ${result.status} for ${scenario.file}: ${result.stderr}`,
    );
  }
  if (scenario.failure && result.status === 0) {
    throw new Error(`expected ${scenario.file} to abort, but the CLI exited 0`);
  }

  const redacted = redactCapturedStream(result.stdout, {
    failure: scenario.failure,
  });
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, redacted);
}

function runCli() {
  const repoRoot = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "..",
  );
  const fixturesDir = path.join(repoRoot, FIXTURES_DIR);
  fs.mkdirSync(fixturesDir, { recursive: true });

  for (const scenario of CAPTURE_SCENARIOS) {
    const outPath = path.join(fixturesDir, scenario.file);
    console.error(`capturing ${scenario.file}`);
    captureScenario(scenario, outPath);
  }
}

const executedDirectly =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (executedDirectly) {
  runCli();
}
