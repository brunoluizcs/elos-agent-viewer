import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { parseTheme } from "../apps/viewer/src/pixel/parse-theme.js";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

const themeDir = path.join(repoRoot, "themes", "masmorra");

const REQUIRED_STATIONS = [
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

const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function pngSize(bytes: Buffer): { width: number; height: number } {
  expect(bytes.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)).toBe(
    true,
  );
  expect(bytes.toString("ascii", 12, 16)).toBe("IHDR");
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
  };
}

describe("masmorra theme", () => {
  it("accepts the dungeon theme at a 16-pixel tile size", () => {
    const document: unknown = JSON.parse(
      readFileSync(path.join(themeDir, "theme.json"), "utf8"),
    );

    const result = parseTheme(document);

    expect(result).toEqual({
      ok: true,
      theme: {
        id: "masmorra",
        type: "map",
        tileSize: 16,
        scale: 3,
        walkSpeed: 4,
        overflowOffset: { x: 1, y: 0 },
        collisionLayer: "collision",
        objectLayer: "stations",
        tiledFile: "dungeon.tmj",
      },
    });
  });

  it("keeps the packed dungeon sheet at 192 by 176", () => {
    const bytes = readFileSync(path.join(themeDir, "dungeon.png"));

    expect(pngSize(bytes)).toEqual({ width: 192, height: 176 });
  });

  it("lists each required station once on a walkable cell", () => {
    const document: unknown = JSON.parse(
      readFileSync(path.join(themeDir, "dungeon.tmj"), "utf8"),
    );
    expect(isRecord(document)).toBe(true);
    if (!isRecord(document)) {
      throw new Error("dungeon map is not an object");
    }

    expect(document.orientation).toBe("orthogonal");
    expect(document.tilewidth).toBe(16);
    expect(document.tileheight).toBe(16);
    const tileSize = document.tilewidth;
    if (typeof tileSize !== "number") {
      throw new Error("tile width is not a number");
    }

    const tilesets = document.tilesets;
    expect(Array.isArray(tilesets)).toBe(true);
    if (!Array.isArray(tilesets) || !isRecord(tilesets[0])) {
      throw new Error("dungeon map has no tileset");
    }
    expect(tilesets[0].image).toBe("dungeon.png");
    expect(tilesets[0].imagewidth).toBe(192);
    expect(tilesets[0].imageheight).toBe(176);

    const layers = document.layers;
    expect(Array.isArray(layers)).toBe(true);
    if (!Array.isArray(layers)) {
      throw new Error("dungeon map has no layers");
    }

    const collision = layers.find(
      (layer) => isRecord(layer) && layer.name === "collision",
    );
    const stations = layers.find(
      (layer) => isRecord(layer) && layer.name === "stations",
    );
    expect(isRecord(collision)).toBe(true);
    expect(isRecord(stations)).toBe(true);
    if (!isRecord(collision) || !isRecord(stations)) {
      throw new Error("collision or stations layer is missing");
    }

    const width = collision.width;
    const data = collision.data;
    const objects = stations.objects;
    expect(typeof width).toBe("number");
    expect(Array.isArray(data)).toBe(true);
    expect(Array.isArray(objects)).toBe(true);
    if (
      typeof width !== "number" ||
      !Array.isArray(data) ||
      !Array.isArray(objects)
    ) {
      throw new Error("collision grid or stations are missing");
    }

    const names = objects.map((object) => {
      expect(isRecord(object)).toBe(true);
      if (!isRecord(object)) {
        throw new Error("station is not an object");
      }
      const name = object.name;
      const x = object.x;
      const y = object.y;
      expect(typeof name).toBe("string");
      expect(typeof x).toBe("number");
      expect(typeof y).toBe("number");
      if (
        typeof name !== "string" ||
        typeof x !== "number" ||
        typeof y !== "number"
      ) {
        throw new Error("station name or position is not usable");
      }
      expect(x % tileSize).toBe(0);
      expect(y % tileSize).toBe(0);
      const index = (y / tileSize) * width + x / tileSize;
      expect(data[index]).toBe(0);
      return name;
    });

    expect(names.slice().sort()).toEqual([...REQUIRED_STATIONS].sort());
  });
});
