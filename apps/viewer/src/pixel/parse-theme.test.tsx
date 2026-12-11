import { describe, expect, it } from "vitest";

import {
  DEFAULT_CHARACTER_ID,
  DEFAULT_MAP_ID,
  parseTheme,
} from "./parse-theme";
import schema from "./theme.schema.json";

describe("parseTheme", () => {
  it("rejects a document missing type and names the default pair", () => {
    const document = {
      id: "custom-room",
      tileSize: 16,
      scale: 3,
      walkSpeed: 4,
      overflowOffset: { x: 1, y: 0 },
      collisionLayer: "collision",
      objectLayer: "stations",
      tiledFile: "room.tmj",
    };

    const result = parseTheme(document);

    expect(DEFAULT_MAP_ID).toBe("escritorio");
    expect(DEFAULT_CHARACTER_ID).toBe("ninja");
    expect(result).toMatchObject({
      ok: false,
      fallback: { map: "escritorio", character: "ninja" },
    });
    if (!result.ok) {
      expect(result.warning).toContain("escritorio");
      expect(result.warning).toContain("ninja");
    }
  });

  it("accepts a valid map document", () => {
    const document = {
      id: "custom-room",
      type: "map",
      tileSize: 16,
      scale: 3,
      walkSpeed: 4,
      overflowOffset: { x: 1, y: 0 },
      collisionLayer: "collision",
      objectLayer: "stations",
      tiledFile: "room.tmj",
      icons: { read: "book" },
    };

    const result = parseTheme(document);

    expect(result).toEqual({ ok: true, theme: document });
    expect(result).not.toHaveProperty("fallback");
    expect(result).not.toHaveProperty("warning");
  });

  it("validates a fixture copy of the example map shape", () => {
    expect(schema.oneOf).toEqual([
      { $ref: "#/$defs/map" },
      { $ref: "#/$defs/character" },
    ]);
    expect(schema.$defs.map.required).toEqual([
      "id",
      "type",
      "tileSize",
      "scale",
      "walkSpeed",
      "overflowOffset",
      "collisionLayer",
      "objectLayer",
      "tiledFile",
    ]);
    expect(schema.$defs.map.required).not.toContain("icons");
    expect(schema.$defs.map.properties.scale.default).toBe(3);
    expect(schema.$defs.map.properties.walkSpeed.default).toBe(4);
    expect(schema.$defs.map.properties.overflowOffset.default).toEqual({
      x: 1,
      y: 0,
    });
    expect(schema.$defs.character.required).toEqual([
      "id",
      "type",
      "frameWidth",
      "frameHeight",
      "animations",
      "variants",
    ]);
    expect(schema.$defs.character.required).not.toContain("tileSize");
    expect(schema.$defs.character.properties).not.toHaveProperty("tileSize");
    expect(schema.$defs.character.properties.animations.required).toEqual([
      "idle",
      "walk",
    ]);
    expect(schema.$defs.directionMap.required).toEqual([
      "up",
      "down",
      "left",
      "right",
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
    };

    expect(parseTheme(exampleTheme)).toEqual({
      ok: true,
      theme: exampleTheme,
    });
  });

  it("accepts a character document that omits tileSize", () => {
    const document = {
      id: "ninja",
      type: "character",
      frameWidth: 32,
      frameHeight: 32,
      animations: {
        idle: { up: 1, down: 0, left: 2, right: 3 },
        walk: { up: 1, down: 0, left: 2, right: 3 },
      },
      variants: ["blue", "green", "red", "yellow", "dark"],
    };

    expect(document).not.toHaveProperty("tileSize");
    expect(parseTheme(document)).toEqual({ ok: true, theme: document });
  });
});
