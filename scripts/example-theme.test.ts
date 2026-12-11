import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { parseTheme } from "../apps/viewer/src/pixel/parse-theme";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

const themeDir = path.join(repoRoot, "themes", "example");
const themeJsonPath = path.join(themeDir, "theme.json");
const tiledPath = path.join(themeDir, "example.tmj");
const tilesPath = path.join(themeDir, "tiles.png");
const readmePath = path.join(repoRoot, "README.md");
const creditsPath = path.join(repoRoot, "CREDITS.md");

const REQUIRED_POINTS = [
  "read",
  "read_2",
  "edit",
  "edit_2",
  "command",
  "command_2",
  "think",
  "think_2",
  "web",
  "web_2",
  "spawn",
  "spawn_2",
  "exit",
  "exit_2",
] as const;

const README_STRINGS = [
  "themes/<id>/theme.json",
  "themes/local/",
  "pnpm run themes:index",
] as const;

const CREDIT_STRINGS = [
  "Ninja Adventure - Asset Pack",
  "Pixel-boy",
  "https://pixel-boy.itch.io/ninja-adventure-asset-pack",
  "kenney_roguelike-indoors",
  "kenney_tiny-dungeon",
  "Kenney",
  "https://kenney.nl",
  "AAA",
] as const;

const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

const exampleTheme = {
  id: "example",
  type: "map",
  tileSize: 16,
  scale: 3,
  walkSpeed: 4,
  overflowOffset: { x: 1, y: 0 },
  collisionLayer: "collision",
  objectLayer: "stations",
  tiledFile: "example.tmj",
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readJson(filePath: string): unknown {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function readPngDimensions(buffer: Buffer): { width: number; height: number } {
  if (!buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error("Not a PNG file");
  }
  const chunkType = buffer.subarray(12, 16).toString("ascii");
  if (chunkType !== "IHDR") {
    throw new Error("PNG missing IHDR chunk");
  }
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

function findLayer(
  map: Record<string, unknown>,
  name: string,
  type: string,
): Record<string, unknown> {
  if (!Array.isArray(map.layers)) {
    throw new Error("map has no layers array");
  }
  const layer = map.layers.find(
    (entry) => isRecord(entry) && entry.name === name && entry.type === type,
  );
  if (!isRecord(layer)) {
    throw new Error(`missing ${type} layer ${name}`);
  }
  return layer;
}

function numberArray(value: unknown): number[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "number")) {
    throw new Error("expected an array of numbers");
  }
  return value;
}

describe("example map theme (REQ-22, NFR-1)", () => {
  it("accepts themes/example/theme.json with tileSize 16", () => {
    const result = parseTheme(readJson(themeJsonPath));

    expect(result).toEqual({ ok: true, theme: exampleTheme });
    if (result.ok && result.theme.type === "map") {
      expect(result.theme.tileSize).toBe(16);
    }
  });

  it("places each required station once on a walkable tile", () => {
    const parsed: unknown = readJson(tiledPath);
    expect(isRecord(parsed)).toBe(true);
    if (!isRecord(parsed)) {
      return;
    }

    expect(parsed.orientation).toBe("orthogonal");
    expect(parsed.tilewidth).toBe(16);
    expect(parsed.tileheight).toBe(16);
    expect(Array.isArray(parsed.tilesets)).toBe(true);
    if (!Array.isArray(parsed.tilesets)) {
      return;
    }
    expect(
      parsed.tilesets.some(
        (tileset) => isRecord(tileset) && tileset.image === "tiles.png",
      ),
    ).toBe(true);

    const collision = findLayer(parsed, "collision", "tilelayer");
    const width = collision.width;
    const height = collision.height;
    expect(width).toBe(8);
    expect(height).toBe(8);
    const grid = numberArray(collision.data);
    expect(grid).toHaveLength(64);

    const stations = findLayer(parsed, "stations", "objectgroup");
    expect(Array.isArray(stations.objects)).toBe(true);
    if (!Array.isArray(stations.objects)) {
      return;
    }

    const names: string[] = [];
    for (const entry of stations.objects) {
      expect(isRecord(entry)).toBe(true);
      if (!isRecord(entry)) {
        return;
      }
      expect(typeof entry.name).toBe("string");
      expect(typeof entry.x).toBe("number");
      expect(typeof entry.y).toBe("number");
      if (
        typeof entry.name !== "string" ||
        typeof entry.x !== "number" ||
        typeof entry.y !== "number" ||
        typeof width !== "number"
      ) {
        return;
      }

      expect(entry.x % 16).toBe(0);
      expect(entry.y % 16).toBe(0);
      const column = entry.x / 16;
      const row = entry.y / 16;
      expect(Number.isInteger(column)).toBe(true);
      expect(Number.isInteger(row)).toBe(true);
      expect(grid[row * width + column]).toBe(0);
      names.push(entry.name);
    }

    expect(names.slice().sort()).toEqual([...REQUIRED_POINTS].sort());
  });

  it("ships an 8x8 sheet of 16x16 tiles", () => {
    const { width, height } = readPngDimensions(fs.readFileSync(tilesPath));
    expect(width).toBe(128);
    expect(height).toBe(128);
  });
});

describe("theme how-to and credits (REQ-22, REQ-23)", () => {
  it("documents the theme folder, local themes, and the index script", () => {
    const readme = fs.readFileSync(readmePath, "utf8");
    for (const text of README_STRINGS) {
      expect(readme).toContain(text);
    }
  });

  it("credits the three packs with author and URL", () => {
    const credits = fs.readFileSync(creditsPath, "utf8");
    for (const text of CREDIT_STRINGS) {
      expect(credits).toContain(text);
    }
  });
});
