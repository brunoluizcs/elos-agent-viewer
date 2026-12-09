import { describe, expect, it } from "vitest";

import { createEasyStarPathfinder } from "./easystar-pathfinder";
import type { CollisionGrid } from "./pixel-world";

function grid(rows: readonly (readonly boolean[])[]): CollisionGrid {
  return {
    width: rows[0]?.length ?? 0,
    height: rows.length,
    blocked: rows,
  };
}

describe("createEasyStarPathfinder", () => {
  it("returns an empty path when every tile of a 3x3 grid is blocked", () => {
    const blocked = grid([
      [true, true, true],
      [true, true, true],
      [true, true, true],
    ]);

    const path = createEasyStarPathfinder().findPath(
      blocked,
      { x: 0, y: 0 },
      { x: 2, y: 2 },
    );

    expect(path).toEqual([]);
  });

  it("walks around a blocked tile and leaves that tile out of the path", () => {
    const blocked = grid([
      [false, true, false],
      [false, false, false],
      [false, false, false],
    ]);

    const path = createEasyStarPathfinder().findPath(
      blocked,
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    );

    expect(path).toEqual([
      { x: 0, y: 0 },
      { x: 0, y: 1 },
      { x: 1, y: 1 },
    ]);
    expect(path).not.toContainEqual({ x: 1, y: 0 });
  });

  it("returns an empty path when the start and end are the same tile", () => {
    const open = grid([
      [false, false],
      [false, false],
    ]);

    expect(
      createEasyStarPathfinder().findPath(open, { x: 1, y: 0 }, { x: 1, y: 0 }),
    ).toEqual([]);
  });
});
