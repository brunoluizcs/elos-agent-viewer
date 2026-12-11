import { describe, expect, it } from "vitest";

import { timeWalk } from "./walk-timing";

describe("timeWalk", () => {
  it("REQ-6: one tile at walkSpeed 4 and minDuration 600 stays at 250ms", () => {
    const result = timeWalk({
      tileCount: 1,
      walkSpeed: 4,
      minDurationMs: 600,
    });
    expect(result).toEqual({ kind: "walk", durationMs: 250 });
  });

  it("REQ-6: twenty tiles at walkSpeed 4 and minDuration 600 arrive at 300ms", () => {
    const result = timeWalk({
      tileCount: 20,
      walkSpeed: 4,
      minDurationMs: 600,
    });
    expect(result).toEqual({ kind: "walk", durationMs: 300 });
  });

  it("REQ-7: empty path snaps to the named point", () => {
    expect(
      timeWalk({ tileCount: 0, walkSpeed: 4, minDurationMs: 600 }),
    ).toEqual({ kind: "snap" });
  });
});
