import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { checkFixtureRedaction } from "./check-fixture-redaction.mjs";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

const scriptPath = path.join(
  repoRoot,
  "scripts",
  "check-fixture-redaction.mjs",
);

function withTempFixtures(
  files: Record<string, string>,
  run: (dir: string) => void,
): void {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fixture-redaction-"));
  try {
    for (const [name, contents] of Object.entries(files)) {
      fs.writeFileSync(path.join(dir, name), contents);
    }
    run(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function runChecker(dir?: string): { status: number | null; stderr: string } {
  const args = [scriptPath];
  if (dir !== undefined) {
    args.push(dir);
  }
  const result = spawnSync(process.execPath, args, {
    cwd: repoRoot,
    encoding: "utf8",
  });
  return { status: result.status, stderr: result.stderr };
}

describe("check-fixture-redaction", () => {
  it("exits 0 for a clean fixture and for a missing fixtures directory", () => {
    withTempFixtures(
      { "read.no-partial.jsonl": '{"type":"assistant"}\n' },
      (dir) => {
        expect(checkFixtureRedaction(dir).ok).toBe(true);
        expect(runChecker(dir).status).toBe(0);
      },
    );

    expect(runChecker().status).toBe(0);
  });

  it("exits non-zero when a fixture line contains /Users/foo", () => {
    withTempFixtures(
      { "read.no-partial.jsonl": '{"path":"/Users/foo/proj"}\n' },
      (dir) => {
        const result = checkFixtureRedaction(dir);
        expect(result.ok).toBe(false);
        expect(result.violations).toEqual([
          {
            file: "read.no-partial.jsonl",
            line: 1,
            pattern: "/Users/",
          },
        ]);
        const run = runChecker(dir);
        expect(run.status).not.toBe(0);
        expect(run.stderr).toContain("/Users/");
      },
    );
  });

  it.each(["CURSOR_API_KEY" + "=secret", "sk-live-token"])(
    "rejects a fixture containing a forbidden token pattern",
    (secret) => {
      withTempFixtures({ "dirty.jsonl": `{"note":"${secret}"}\n` }, (dir) => {
        expect(checkFixtureRedaction(dir).ok).toBe(false);
        expect(runChecker(dir).status).not.toBe(0);
      });
    },
  );
});
