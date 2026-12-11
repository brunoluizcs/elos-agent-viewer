import { describe, expect, it } from "vitest";

import { readTiledMap } from "./read-tiled-map";

function tinyMap(overrides: {
  readonly data?: readonly number[];
  readonly objects?: readonly { name: string; x: number; y: number }[];
  readonly layerX?: number;
  readonly layerY?: number;
}) {
  return {
    width: 3,
    height: 3,
    tilewidth: 16,
    tileheight: 16,
    layers: [
      {
        type: "tilelayer",
        name: "collision",
        data: overrides.data ?? [0, 1, 0, 0, 0, 2, 0, 0, 0],
      },
      {
        type: "objectgroup",
        name: "stations",
        x: overrides.layerX ?? 0,
        y: overrides.layerY ?? 0,
        objects: overrides.objects ?? [
          { name: "read", x: 16, y: 16 },
          { name: "spawn", x: 0, y: 32 },
        ],
      },
    ],
  };
}

describe("readTiledMap", () => {
  it("treats gid 0 as walkable and any other gid as blocked", () => {
    const view = readTiledMap(tinyMap({}), {
      collisionLayer: "collision",
      objectLayer: "stations",
    });

    expect(view.collision.blocked[0]).toEqual([false, true, false]);
    expect(view.collision.blocked[1]).toEqual([false, false, true]);
    expect(view.collision.width).toBe(3);
    expect(view.collision.height).toBe(3);
  });

  it("converts object pixels to tiles with floor division", () => {
    const view = readTiledMap(
      tinyMap({
        objects: [
          { name: "read", x: 16, y: 16 },
          { name: "think", x: 0, y: 32 },
        ],
      }),
      { collisionLayer: "collision", objectLayer: "stations" },
    );

    expect(view.points).toContainEqual({
      name: "read",
      tile: { x: 1, y: 1 },
    });
    expect(view.points).toContainEqual({
      name: "think",
      tile: { x: 0, y: 2 },
    });
    expect(view.tileWidth).toBe(16);
    expect(view.tileHeight).toBe(16);
  });

  it("adds the object layer origin before converting pixels", () => {
    const view = readTiledMap(
      tinyMap({
        layerX: 16,
        layerY: 0,
        objects: [{ name: "read", x: 0, y: 16 }],
      }),
      { collisionLayer: "collision", objectLayer: "stations" },
    );

    expect(view.points).toEqual([{ name: "read", tile: { x: 1, y: 1 } }]);
  });

  it("throws when the named collision layer is missing", () => {
    expect(() =>
      readTiledMap(tinyMap({}), {
        collisionLayer: "walls",
        objectLayer: "stations",
      }),
    ).toThrow(/walls/);
  });
});
