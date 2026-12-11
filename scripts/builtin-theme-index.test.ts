import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

const builtinIndexPath = path.join(repoRoot, "themes", "index.json");
const themesDir = path.join(repoRoot, "themes");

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

function readBuiltinThemeIndex(): ThemeIndex {
  const parsed: unknown = JSON.parse(fs.readFileSync(builtinIndexPath, "utf8"));
  expect(isThemeIndex(parsed)).toBe(true);
  if (!isThemeIndex(parsed)) {
    throw new Error(`Invalid built-in theme index at ${builtinIndexPath}`);
  }
  return parsed;
}

function collectThemeIdsFromDisk(): { maps: string[]; characters: string[] } {
  const maps: string[] = [];
  const characters: string[] = [];

  for (const entry of fs.readdirSync(themesDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === "local") {
      continue;
    }
    const themeJsonPath = path.join(themesDir, entry.name, "theme.json");
    if (!fs.existsSync(themeJsonPath)) {
      continue;
    }
    const doc: unknown = JSON.parse(fs.readFileSync(themeJsonPath, "utf8"));
    if (!isRecord(doc)) {
      continue;
    }
    const id = typeof doc.id === "string" ? doc.id : entry.name;
    if (doc.type === "map") {
      maps.push(id);
    } else if (doc.type === "character") {
      characters.push(id);
    }
  }

  maps.sort();
  characters.sort();
  return { maps, characters };
}

describe("committed themes/index.json (REQ-20)", () => {
  it("lists escritorio, masmorra, ninja, and example", () => {
    const index = readBuiltinThemeIndex();

    expect(index.maps).toEqual(
      expect.arrayContaining(["escritorio", "masmorra", "example"]),
    );
    expect(index.characters).toEqual(expect.arrayContaining(["ninja"]));

    const allIds = [...index.maps, ...index.characters];
    expect(allIds).toEqual(
      expect.arrayContaining(["escritorio", "masmorra", "ninja", "example"]),
    );
    expect(allIds).toHaveLength(4);
  });

  it("matches built-in folders that have theme.json and excludes asset-only folders", () => {
    const index = readBuiltinThemeIndex();
    const onDisk = collectThemeIdsFromDisk();

    expect(index.maps).toEqual(onDisk.maps);
    expect(index.characters).toEqual(onDisk.characters);

    const listed = new Set([...index.maps, ...index.characters]);
    expect(listed.has("default-icons")).toBe(false);
  });
});
