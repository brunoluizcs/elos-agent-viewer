import { describe, expect, it } from "vitest";

import { frameRow, motionClip, resolvePlayback } from "./sprite-frame";

const directions = { up: 1, down: 4, left: 2, right: 3 };

describe("resolvePlayback (REQ-32)", () => {
  it("plays the requested animation when that sheet is available", () => {
    expect(
      resolvePlayback({
        animation: "walk",
        walkAvailable: true,
        idleAvailable: false,
      }),
    ).toEqual({ animation: "walk", actorKept: true });
  });

  it("resolves a missing walk sheet to idle", () => {
    expect(
      resolvePlayback({
        animation: "walk",
        walkAvailable: false,
        idleAvailable: true,
      }),
    ).toEqual({ animation: "idle", actorKept: true });
  });

  it("returns idle and keeps the actor when the idle sheet is missing", () => {
    expect(
      resolvePlayback({
        animation: "idle",
        walkAvailable: false,
        idleAvailable: false,
      }),
    ).toEqual({ animation: "idle", actorKept: true });
    expect(
      resolvePlayback({
        animation: "walk",
        walkAvailable: false,
        idleAvailable: false,
      }),
    ).toEqual({ animation: "idle", actorKept: true });
  });
});

describe("motionClip (REQ-32)", () => {
  it("returns walk while moving when the walk sheet is available", () => {
    expect(
      motionClip({
        moving: true,
        sceneAnimation: "idle",
        walkAvailable: true,
        idleAvailable: true,
      }),
    ).toBe("walk");
  });

  it("returns the scene animation when the actor is not moving", () => {
    expect(
      motionClip({
        moving: false,
        sceneAnimation: "walk",
        walkAvailable: true,
        idleAvailable: true,
      }),
    ).toBe("walk");
    expect(
      motionClip({
        moving: false,
        sceneAnimation: "idle",
        walkAvailable: true,
        idleAvailable: true,
      }),
    ).toBe("idle");
  });

  it("falls back when moving but the walk sheet is missing", () => {
    expect(
      motionClip({
        moving: true,
        sceneAnimation: "walk",
        walkAvailable: false,
        idleAvailable: true,
      }),
    ).toBe("idle");
  });
});

describe("frameRow (REQ-33)", () => {
  it("uses the theme row for a positive dx as right", () => {
    expect(frameRow({ dx: 1, dy: 0, directions })).toBe(3);
  });

  it("uses the theme row for a negative dy as up", () => {
    expect(frameRow({ dx: 0, dy: -1, directions })).toBe(1);
  });

  it("lets the larger axis win and breaks a tie toward horizontal", () => {
    expect(frameRow({ dx: 1, dy: -4, directions })).toBe(1);
    expect(frameRow({ dx: -2, dy: 2, directions })).toBe(2);
    expect(frameRow({ dx: 2, dy: -2, directions })).toBe(3);
  });

  it("keeps the previous row on a zero step, or down when there is none", () => {
    expect(frameRow({ dx: 0, dy: 0, directions, previousRow: 7 })).toBe(7);
    expect(frameRow({ dx: 0, dy: 0, directions, previousRow: 0 })).toBe(0);
    expect(frameRow({ dx: 0, dy: 0, directions })).toBe(4);
  });
});
