import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { CharacterTheme } from "./parse-theme";
import { parseTheme } from "./parse-theme";
import { describePhaserPreload } from "./phaser-world";
import { planActorSheets, planThemeAssets } from "./theme-assets";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);

const officeMapPath = path.join(repoRoot, "themes", "escritorio", "office.tmj");
const ninjaThemePath = path.join(repoRoot, "themes", "ninja", "theme.json");
const mapBaseUrl = "/themes/escritorio";
const characterBaseUrl = "/themes/ninja";

function readJson(filePath: string): unknown {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function loadCharacterTheme(filePath: string): CharacterTheme {
  const parsed = parseTheme(readJson(filePath));
  if (!parsed.ok || parsed.theme.type !== "character") {
    throw new Error(`expected a character theme at ${filePath}`);
  }
  return parsed.theme;
}

describe("describePhaserPreload", () => {
  it("REQ-30: the office map preloads the tileset URL from planThemeAssets", () => {
    const document = readJson(officeMapPath);
    const plan = planThemeAssets(document, mapBaseUrl);
    const character = loadCharacterTheme(ninjaThemePath);

    const described = describePhaserPreload({
      mapDocument: document,
      mapBaseUrl,
      character,
      characterBaseUrl,
      actorIds: ["main"],
    });

    expect(described.tileset).toEqual(plan);
    expect(described.tileset.kind).toBe("tileset");
  });

  it("REQ-31: a cast of main and worker-a preloads the green sheets and every variant", () => {
    const document = readJson(officeMapPath);
    const character = loadCharacterTheme(ninjaThemePath);
    const actorIds = ["main", "worker-a"] as const;
    const described = describePhaserPreload({
      mapDocument: document,
      mapBaseUrl,
      character,
      characterBaseUrl,
      actorIds,
    });
    const cast = planActorSheets(character, actorIds, characterBaseUrl);
    const worker = described.sheets.find(
      (sheet) => sheet.actorId === "worker-a",
    );
    const urls = described.sheets.flatMap((sheet) => [
      sheet.idleUrl,
      sheet.walkUrl,
    ]);

    expect(described.sheets).toEqual(expect.arrayContaining([...cast]));
    expect(worker?.idleUrl.endsWith("/green-idle.png")).toBe(true);
    expect(worker?.walkUrl.endsWith("/green-walk.png")).toBe(true);
    for (const variant of character.variants) {
      expect(urls.some((url) => url.endsWith(`/${variant}-idle.png`))).toBe(
        true,
      );
      expect(urls.some((url) => url.endsWith(`/${variant}-walk.png`))).toBe(
        true,
      );
    }
  });
});
