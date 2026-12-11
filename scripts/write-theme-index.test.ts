import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { writeThemeIndex } from "./write-theme-index.mjs";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

const scriptPath = path.join(repoRoot, "scripts", "write-theme-index.mjs");

type ThemeIndex = {
  maps: string[];
  characters: string[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isThemeIndex(value: unknown): value is ThemeIndex {
  if (!isRecord(value)) {
    return false;
  }
  return (
    Array.isArray(value.maps) &&
    value.maps.every((item) => typeof item === "string") &&
    Array.isArray(value.characters) &&
    value.characters.every((item) => typeof item === "string")
  );
}

function readThemeIndex(filePath: string): ThemeIndex {
  const parsed: unknown = JSON.parse(fs.readFileSync(filePath, "utf8"));
  expect(isThemeIndex(parsed)).toBe(true);
  if (!isThemeIndex(parsed)) {
    throw new Error(`Invalid theme index at ${filePath}`);
  }
  return parsed;
}

function withTempRoot(run: (root: string) => void): void {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "write-theme-index-"));
  try {
    run(root);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

function writeThemeJson(
  dir: string,
  id: string,
  type: "map" | "character",
): void {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, "theme.json"),
    `${JSON.stringify({ id, type })}\n`,
    "utf8",
  );
}

function runCli(root: string): { status: number | null } {
  const result = spawnSync(process.execPath, [scriptPath, "--root", root], {
    cwd: repoRoot,
    encoding: "utf8",
  });
  return { status: result.status };
}

describe("writeThemeIndex", () => {
  it("lists built-in themes and reports a missing local folder as an empty list (REQ-20)", () => {
    withTempRoot((root) => {
      writeThemeJson(
        path.join(root, "themes", "escritorio"),
        "escritorio",
        "map",
      );

      const result = writeThemeIndex(root);

      expect(result.builtin.maps).toEqual(["escritorio"]);
      expect(result.builtin.characters).toEqual([]);
      expect(result.local).toEqual({ maps: [], characters: [] });
      expect(result.wroteLocalIndex).toBe(false);
      expect(result.localPath).toBeNull();

      const onDisk = readThemeIndex(result.builtinPath);
      expect(onDisk.maps).toContain("escritorio");
      expect(
        fs.existsSync(path.join(root, "themes", "local", "index.json")),
      ).toBe(false);

      expect(runCli(root).status).toBe(0);
    });
  });

  it("writes the local index when themes/local exists (REQ-20)", () => {
    withTempRoot((root) => {
      writeThemeJson(
        path.join(root, "themes", "escritorio"),
        "escritorio",
        "map",
      );
      writeThemeJson(
        path.join(root, "themes", "local", "my-map"),
        "my-map",
        "map",
      );

      const result = writeThemeIndex(root);

      expect(result.wroteLocalIndex).toBe(true);
      expect(result.local.maps).toEqual(["my-map"]);
      expect(result.local.characters).toEqual([]);
      expect(result.localPath).not.toBeNull();

      if (result.localPath === null) {
        throw new Error("expected local index path");
      }

      const localOnDisk = readThemeIndex(result.localPath);
      expect(localOnDisk.maps).toEqual(["my-map"]);
    });
  });

  it("ignores themes/local when scanning the built-in index", () => {
    withTempRoot((root) => {
      writeThemeJson(
        path.join(root, "themes", "escritorio"),
        "escritorio",
        "map",
      );
      writeThemeJson(
        path.join(root, "themes", "local", "local-only"),
        "local-only",
        "character",
      );

      const result = writeThemeIndex(root);

      expect(result.builtin.maps).toEqual(["escritorio"]);
      expect(result.builtin.characters).toEqual([]);
      expect(result.local.characters).toEqual(["local-only"]);
    });
  });
});

describe("REQ-21 themes/local gitignore", () => {
  it("ignores themes/local/ in the repository .gitignore", () => {
    const gitignore = fs.readFileSync(
      path.join(repoRoot, ".gitignore"),
      "utf8",
    );
    expect(gitignore).toMatch(/(^|\n)themes\/local\//);
  });
});
