import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { buildSceneFixtures } from "./build-scene-fixtures.js";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

const SCENE_KEYS = [
  "id",
  "actor",
  "scene",
  "targets",
  "startedAt",
  "minDuration",
  "status",
  "sourceEvents",
] as const;

const SCENE_STATUSES = ["active", "done", "failed"] as const;

const EXPECTED_STEMS = [
  "read.no-partial",
  "subagent.no-partial",
  "failed.no-partial",
  "edit-test.no-partial",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === "string")
  );
}

function assertSceneShape(value: unknown): void {
  expect(isRecord(value)).toBe(true);
  if (!isRecord(value)) {
    return;
  }

  for (const key of SCENE_KEYS) {
    expect(value).toHaveProperty(key);
  }
  expect(typeof value.id).toBe("string");
  expect(value.id).not.toBe("");
  expect(typeof value.actor).toBe("string");
  expect(typeof value.scene).toBe("string");
  expect(isStringArray(value.targets)).toBe(true);
  expect(typeof value.startedAt).toBe("number");
  expect(value.minDuration).toBe(600);
  expect(SCENE_STATUSES).toContain(value.status);
  expect(isStringArray(value.sourceEvents)).toBe(true);
}

describe("buildSceneFixtures", () => {
  it("writes scene JSON with renderer-port fields, including a failed status", async () => {
    const built = await buildSceneFixtures({ repoRoot });

    expect(built.map((item) => item.stem)).toEqual([...EXPECTED_STEMS]);

    for (const item of built) {
      const expectedPath = path.join(
        repoRoot,
        "apps/viewer/public/fixtures/scenes",
        `${item.stem}.scenes.json`,
      );
      expect(item.outputPath).toBe(expectedPath);

      const parsed: unknown = JSON.parse(readFileSync(item.outputPath, "utf8"));
      expect(Array.isArray(parsed)).toBe(true);
      if (!Array.isArray(parsed)) {
        continue;
      }

      expect(parsed.length).toBeGreaterThan(0);
      expect(parsed).toEqual(item.scenes);
      for (const scene of parsed) {
        assertSceneShape(scene);
      }
    }

    const failed = built.find((item) => item.stem === "failed.no-partial");
    expect(failed).toBeDefined();
    if (failed === undefined) {
      return;
    }
    expect(failed.scenes.some((scene) => scene.status === "failed")).toBe(true);

    const read = built.find((item) => item.stem === "read.no-partial");
    expect(read).toBeDefined();
    if (read === undefined) {
      return;
    }
    expect(read.scenes.length).toBeGreaterThan(0);
  });
});
