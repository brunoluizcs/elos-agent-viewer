import type { CollisionGrid, NamedPoint, TilePoint } from "./pixel-world";

export type TiledLayerNames = {
  readonly collisionLayer: string;
  readonly objectLayer: string;
};

export type TiledMapView = {
  readonly collision: CollisionGrid;
  readonly points: readonly NamedPoint[];
  readonly tileWidth: number;
  readonly tileHeight: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function positiveInteger(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    throw new Error(`${label} must be an integer >= 1`);
  }
  return value;
}

function finiteNumber(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number`);
  }
  return value;
}

function numberOrZero(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return 0;
  }
  return value;
}

/**
 * A parsed Tiled `.tmj`.
 * A gid of 0 is walkable. Any other gid is blocked.
 * Object `x` and `y` are pixels; the tile is `floor(x / tilewidth)`, `floor(y / tileheight)`.
 */
export function readTiledMap(
  document: unknown,
  layers: TiledLayerNames,
): TiledMapView {
  if (!isRecord(document)) {
    throw new Error("Tiled map must be a JSON object");
  }

  const width = positiveInteger(document.width, "map width");
  const height = positiveInteger(document.height, "map height");
  const tileWidth = positiveInteger(document.tilewidth, "tilewidth");
  const tileHeight = positiveInteger(document.tileheight, "tileheight");

  if (!Array.isArray(document.layers)) {
    throw new Error("Tiled map is missing layers");
  }

  const collision = collisionGrid(
    document.layers,
    layers.collisionLayer,
    width,
    height,
  );
  const points = namedPoints(
    document.layers,
    layers.objectLayer,
    tileWidth,
    tileHeight,
  );

  return {
    collision,
    points,
    tileWidth,
    tileHeight,
  };
}

function collisionGrid(
  layers: readonly unknown[],
  layerName: string,
  width: number,
  height: number,
): CollisionGrid {
  const layer = findLayer(layers, layerName);
  if (layer === null || !Array.isArray(layer.data)) {
    throw new Error(`Tiled map is missing collision layer "${layerName}"`);
  }

  const blocked: boolean[][] = [];
  for (let y = 0; y < height; y += 1) {
    const row: boolean[] = [];
    for (let x = 0; x < width; x += 1) {
      const gid = layer.data[y * width + x];
      if (typeof gid !== "number" || !Number.isFinite(gid)) {
        throw new Error(
          `Collision layer "${layerName}" has a non-numeric gid at ${x},${y}`,
        );
      }
      row.push(gid !== 0);
    }
    blocked.push(row);
  }

  return { width, height, blocked };
}

function namedPoints(
  layers: readonly unknown[],
  layerName: string,
  tileWidth: number,
  tileHeight: number,
): NamedPoint[] {
  const layer = findLayer(layers, layerName);
  if (layer === null || !Array.isArray(layer.objects)) {
    throw new Error(`Tiled map is missing object layer "${layerName}"`);
  }

  const originX = numberOrZero(layer.x);
  const originY = numberOrZero(layer.y);
  const byName = new Map<string, TilePoint>();

  for (const entry of layer.objects) {
    if (!isRecord(entry)) {
      continue;
    }
    const name = entry.name;
    if (typeof name !== "string" || name.length === 0) {
      continue;
    }
    const pixelX = finiteNumber(entry.x, `object "${name}" x`) + originX;
    const pixelY = finiteNumber(entry.y, `object "${name}" y`) + originY;
    byName.set(name, {
      x: Math.floor(pixelX / tileWidth),
      y: Math.floor(pixelY / tileHeight),
    });
  }

  return [...byName.entries()].map(([name, tile]) => ({ name, tile }));
}

function findLayer(
  layers: readonly unknown[],
  layerName: string,
): Record<string, unknown> | null {
  for (const layer of layers) {
    if (!isRecord(layer)) {
      continue;
    }
    if (layer.name === layerName) {
      return layer;
    }
  }
  return null;
}
