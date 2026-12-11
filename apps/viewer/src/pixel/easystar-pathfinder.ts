import { js as EasyStar } from "easystarjs";

import type { CollisionGrid, Pathfinder, TilePoint } from "./pixel-world";

function inside(grid: CollisionGrid, tile: TilePoint): boolean {
  return (
    tile.x >= 0 && tile.y >= 0 && tile.x < grid.width && tile.y < grid.height
  );
}

function toNumberRows(grid: CollisionGrid): number[][] {
  return grid.blocked.map((row) => row.map((cell) => (cell ? 1 : 0)));
}

function tilesFrom(path: { x: number; y: number }[]): readonly TilePoint[] {
  if (!Array.isArray(path) || path.length === 0) {
    return [];
  }
  return path.map((step) => ({ x: step.x, y: step.y }));
}

/** The only module that imports `easystarjs`. */
export function createEasyStarPathfinder(): Pathfinder {
  return {
    findPath(grid, from, to) {
      if (!inside(grid, from) || !inside(grid, to)) {
        return [];
      }

      const easystar = new EasyStar();
      easystar.enableSync();
      easystar.setGrid(toNumberRows(grid));
      easystar.setAcceptableTiles([0]);
      easystar.disableDiagonals();

      let found: readonly TilePoint[] = [];
      easystar.findPath(from.x, from.y, to.x, to.y, (path) => {
        found = tilesFrom(path);
      });
      easystar.calculate();
      return found;
    },
  };
}
