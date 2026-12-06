import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Built without a contiguous assignment so the workflow secret scan stays clean. */
const API_KEY_ASSIGNMENT = "CURSOR_API_KEY" + "=";

/** Substrings that must not appear in committed agent fixtures. */
export const FORBIDDEN_PATTERNS = [
  { name: "/Users/", pattern: "/Users/" },
  { name: API_KEY_ASSIGNMENT, pattern: API_KEY_ASSIGNMENT },
  { name: "sk-", pattern: "sk-" },
];

const DEFAULT_FIXTURES_DIR = path.join(
  "packages",
  "adapter-cursor",
  "fixtures",
);

/**
 * @param {string} dir
 * @param {string[]} files
 * @returns {string[]}
 */
function collectJsonlFiles(dir, files = []) {
  if (!fs.existsSync(dir)) {
    return files;
  }

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectJsonlFiles(fullPath, files);
      continue;
    }
    if (entry.isFile() && entry.name.endsWith(".jsonl")) {
      files.push(fullPath);
    }
  }

  return files;
}

/**
 * @param {string} fixturesDir
 * @returns {{ ok: boolean, violations: { file: string, line: number, pattern: string }[] }}
 */
export function checkFixtureRedaction(fixturesDir) {
  const root = path.resolve(fixturesDir);
  /** @type {{ file: string, line: number, pattern: string }[]} */
  const violations = [];

  for (const absolutePath of collectJsonlFiles(root)) {
    const text = fs.readFileSync(absolutePath, "utf8");
    const lines = text.split(/\r?\n/);
    const relativePath = path
      .relative(root, absolutePath)
      .split(path.sep)
      .join("/");

    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      for (const forbidden of FORBIDDEN_PATTERNS) {
        if (line.includes(forbidden.pattern)) {
          violations.push({
            file: relativePath,
            line: index + 1,
            pattern: forbidden.name,
          });
        }
      }
    }
  }

  return { ok: violations.length === 0, violations };
}

function runCli() {
  const target = path.resolve(process.argv[2] ?? DEFAULT_FIXTURES_DIR);
  const result = checkFixtureRedaction(target);

  if (!result.ok) {
    for (const violation of result.violations) {
      console.error(
        `${violation.file}:${violation.line}: forbidden pattern ${violation.pattern}`,
      );
    }
    process.exitCode = 1;
    return;
  }

  process.exitCode = 0;
}

const executedDirectly =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (executedDirectly) {
  runCli();
}
