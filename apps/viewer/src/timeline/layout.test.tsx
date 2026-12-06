// @vitest-environment jsdom

import type { Scene } from "@agent-viewer/renderer-port";
import { describe, expect, it } from "vitest";

import {
  PX_PER_MS,
  blockLabel,
  blockLeftPx,
  blockWidthPx,
  lanesForScenes,
  timelineExtentPx,
} from "./layout";

function scene(overrides: Partial<Scene> = {}): Scene {
  return {
    id: "scene-1",
    actor: "main",
    scene: "thinking",
    targets: [],
    startedAt: 0,
    minDuration: 600,
    status: "done",
    sourceEvents: [],
    ...overrides,
  };
}

describe("timeline layout", () => {
  it("scales offset and width from startedAt and minDuration", () => {
    expect(blockLeftPx(600)).toBe(600 * PX_PER_MS);
    expect(blockWidthPx(600)).toBe(600 * PX_PER_MS);
  });

  it("extends the track through the latest block", () => {
    const scenes = [
      scene({ id: "early", startedAt: 0, minDuration: 600 }),
      scene({ id: "late", startedAt: 600, minDuration: 600 }),
    ];

    expect(timelineExtentPx(scenes)).toBe(blockLeftPx(600) + blockWidthPx(600));
  });

  it("labels four reading targets as a file count", () => {
    const label = blockLabel("reading_file", ["a.ts", "b.ts", "c.ts", "d.ts"]);

    expect(label).toBe("4 files");
  });

  it("uses a single target as the label", () => {
    expect(blockLabel("reading_file", ["./note.txt"])).toBe("./note.txt");
  });

  it("joins two or three targets", () => {
    expect(blockLabel("editing_file", ["a.ts", "b.ts"])).toBe("a.ts, b.ts");
  });

  it("falls back to the scene kind when there are no targets", () => {
    expect(blockLabel("thinking", [])).toBe("thinking");
  });

  it("places main first and orders other actors by name", () => {
    const lanes = lanesForScenes([
      scene({ id: "w", actor: "worker-b", startedAt: 0 }),
      scene({ id: "a", actor: "worker-a", startedAt: 600 }),
      scene({ id: "m", actor: "main", startedAt: 1200 }),
    ]);

    expect(lanes.map((lane) => lane.actor)).toEqual([
      "main",
      "worker-a",
      "worker-b",
    ]);
  });

  it("orders blocks in a lane by startedAt", () => {
    const lanes = lanesForScenes([
      scene({ id: "later", actor: "main", startedAt: 1200 }),
      scene({ id: "earlier", actor: "main", startedAt: 0 }),
    ]);

    expect(lanes[0]?.scenes.map((item) => item.id)).toEqual([
      "earlier",
      "later",
    ]);
  });
});
