import { describe, expect, it } from "vitest";

import { frameCamera } from "./camera-frame";

const MAP_100: { width: number; height: number } = { width: 100, height: 100 };

describe("frameCamera", () => {
  it("REQ-25: 100×100 map, theme scale 3, 250×250 viewport yields scale 2 and whole-map", () => {
    const result = frameCamera({
      mapPixels: MAP_100,
      viewportPixels: { width: 250, height: 250 },
      themeScale: 3,
      actorBounds: { x: 40, y: 40, width: 20, height: 20 },
      tileSize: 16,
    });

    expect(result.mode).toBe("whole-map");
    expect(result.scale).toBe(2);
    expect(result.bounds).toEqual({ x: 0, y: 0, width: 100, height: 100 });
  });

  it("REQ-25: viewport smaller than the map at 1× yields actors mode, scale 1, and a 1-tile margin", () => {
    const actorBounds = { x: 40, y: 40, width: 20, height: 20 };
    const tileSize = 16;

    const result = frameCamera({
      mapPixels: MAP_100,
      viewportPixels: { width: 80, height: 80 },
      themeScale: 3,
      actorBounds,
      tileSize,
    });

    expect(result.mode).toBe("actors");
    expect(result.scale).toBe(1);
    expect(result.bounds).toEqual({
      x: actorBounds.x - tileSize,
      y: actorBounds.y - tileSize,
      width: actorBounds.width + 2 * tileSize,
      height: actorBounds.height + 2 * tileSize,
    });
  });

  it("REQ-25: a later viewport that fits the map returns whole-map again", () => {
    const sharedInput = {
      mapPixels: MAP_100,
      themeScale: 3,
      actorBounds: { x: 40, y: 40, width: 20, height: 20 },
      tileSize: 16,
    };

    const cramped = frameCamera({
      ...sharedInput,
      viewportPixels: { width: 80, height: 80 },
    });
    expect(cramped.mode).toBe("actors");

    const roomy = frameCamera({
      ...sharedInput,
      viewportPixels: { width: 250, height: 250 },
    });
    expect(roomy.mode).toBe("whole-map");
    expect(roomy.scale).toBe(2);
  });
});
