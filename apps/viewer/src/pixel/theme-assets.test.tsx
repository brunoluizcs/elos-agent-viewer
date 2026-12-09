import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { CharacterTheme } from "./parse-theme";
import { parseTheme } from "./parse-theme";
import { castOrder, planActorSheets, planThemeAssets } from "./theme-assets";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);

const officeMapPath = path.join(repoRoot, "themes", "escritorio", "office.tmj");
const ninjaThemePath = path.join(repoRoot, "themes", "ninja", "theme.json");

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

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

function firstTilesetImage(document: unknown): {
  filename: string;
  tileset: Record<string, unknown>;
} {
  if (!isRecord(document) || !Array.isArray(document.tilesets)) {
    throw new Error("map document is missing tilesets");
  }
  const first: unknown = document.tilesets[0];
  if (!isRecord(first) || typeof first.image !== "string") {
    throw new Error("first tileset is missing an image filename");
  }
  return { filename: first.image, tileset: first };
}

describe("planThemeAssets (REQ-30)", () => {
  it("names a single tileset file beside the map and keeps document spacing", () => {
    const spacing = 4;
    const document = {
      tilesets: [
        {
          image: "tile.png",
          tilewidth: 16,
          tileheight: 16,
          margin: 2,
          spacing,
          columns: 8,
        },
      ],
    };

    expect(planThemeAssets(document, "/themes/example")).toEqual({
      kind: "tileset",
      url: "/themes/example/tile.png",
      tileWidth: 16,
      tileHeight: 16,
      margin: 2,
      spacing,
      columns: 8,
    });
  });

  it("returns kind none and does not throw when the tileset has no image", () => {
    const document = { tilesets: [{ tilewidth: 16, tileheight: 16 }] };

    expect(() => planThemeAssets(document, "/themes/example")).not.toThrow();
    expect(planThemeAssets(document, "/themes/example")).toEqual({
      kind: "none",
    });
  });

  it("returns kind none when the map has no tileset", () => {
    expect(planThemeAssets({}, "/themes/example")).toEqual({ kind: "none" });
    expect(planThemeAssets(null, "/themes/example")).toEqual({ kind: "none" });
  });

  it("returns kind none when the image contains a slash or ..", () => {
    expect(
      planThemeAssets(
        { tilesets: [{ image: "tiles/tile.png" }] },
        "/themes/example",
      ),
    ).toEqual({ kind: "none" });
    expect(
      planThemeAssets(
        { tilesets: [{ image: "../tile.png" }] },
        "/themes/example",
      ),
    ).toEqual({ kind: "none" });
  });

  it("uses finite margin and spacing, and derives columns when they are absent", () => {
    expect(
      planThemeAssets(
        {
          tilesets: [
            {
              image: "tile.png",
              imagewidth: 48,
              tilewidth: 16,
              tileheight: 16,
              margin: Number.POSITIVE_INFINITY,
              spacing: Number.NaN,
            },
          ],
        },
        "/themes/example",
      ),
    ).toEqual({
      kind: "tileset",
      url: "/themes/example/tile.png",
      tileWidth: 16,
      tileHeight: 16,
      margin: 0,
      spacing: 0,
      columns: 3,
    });
  });

  it("keeps a positive integer columns value instead of dividing the image", () => {
    const plan = planThemeAssets(
      {
        tilesets: [
          {
            image: "tile.png",
            columns: 5,
            imagewidth: 64,
            tilewidth: 16,
            tileheight: 16,
          },
        ],
      },
      "/themes/example",
    );

    expect(plan).toMatchObject({ kind: "tileset", columns: 5 });
  });

  it("reads the office tileset filename and does not invent a path", () => {
    const document = readJson(officeMapPath);
    const { filename, tileset } = firstTilesetImage(document);
    const plan = planThemeAssets(document, "/themes/escritorio");

    expect(plan.kind).toBe("tileset");
    if (plan.kind !== "tileset") {
      return;
    }
    expect(plan.url).toBe(`/themes/escritorio/${filename}`);
    expect(plan.url.endsWith(`/${filename}`)).toBe(true);
    expect(plan.spacing).toBe(tileset.spacing);
    expect(plan.margin).toBe(tileset.margin);
    expect(plan.columns).toBe(tileset.columns);
    expect(plan.tileWidth).toBe(tileset.tilewidth);
    expect(plan.tileHeight).toBe(tileset.tileheight);
  });
});

describe("castOrder", () => {
  it("pins main at index 0 and keeps the other ids in first-seen order", () => {
    expect(castOrder(["worker-a", "main"])).toEqual(["main", "worker-a"]);
    expect(castOrder(["b", "main", "a", "b"])).toEqual(["main", "b", "a"]);
  });

  it("keeps first-seen order when main is absent", () => {
    expect(castOrder(["worker-b", "worker-a", "worker-b"])).toEqual([
      "worker-b",
      "worker-a",
    ]);
  });
});

describe("planActorSheets (REQ-31)", () => {
  it("gives main the first ninja variant and worker-a the second, at 32×32", () => {
    const theme = loadCharacterTheme(ninjaThemePath);
    const sheets = planActorSheets(
      theme,
      ["main", "worker-a"],
      "/themes/ninja",
    );

    expect(theme.frameWidth).toBe(32);
    expect(theme.frameHeight).toBe(32);
    expect(sheets).toEqual([
      {
        actorId: "main",
        variant: "blue",
        idleUrl: "/themes/ninja/blue-idle.png",
        walkUrl: "/themes/ninja/blue-walk.png",
        frameWidth: theme.frameWidth,
        frameHeight: theme.frameHeight,
      },
      {
        actorId: "worker-a",
        variant: "green",
        idleUrl: "/themes/ninja/green-idle.png",
        walkUrl: "/themes/ninja/green-walk.png",
        frameWidth: theme.frameWidth,
        frameHeight: theme.frameHeight,
      },
    ]);
  });

  it("still gives main the first variant when main is not listed first", () => {
    const theme = loadCharacterTheme(ninjaThemePath);
    const sheets = planActorSheets(
      theme,
      ["worker-a", "main"],
      "/themes/ninja",
    );

    expect(sheets.map((sheet) => sheet.actorId)).toEqual(["main", "worker-a"]);
    expect(sheets[0]?.idleUrl).toBe("/themes/ninja/blue-idle.png");
    expect(sheets[1]?.walkUrl).toBe("/themes/ninja/green-walk.png");
  });

  it("copies frame size from the character theme", () => {
    const character: CharacterTheme = {
      id: "hero",
      type: "character",
      frameWidth: 24,
      frameHeight: 40,
      animations: {
        idle: { up: 0, down: 1, left: 2, right: 3 },
        walk: { up: 0, down: 1, left: 2, right: 3 },
      },
      variants: ["blue", "green"],
    };

    const sheets = planActorSheets(character, ["main"], "/themes/hero");

    expect(sheets[0]).toMatchObject({
      frameWidth: 24,
      frameHeight: 40,
      idleUrl: "/themes/hero/blue-idle.png",
      walkUrl: "/themes/hero/blue-walk.png",
    });
  });
});
