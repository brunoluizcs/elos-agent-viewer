import type { Scene } from "@agent-viewer/renderer-port";
import { describe, expect, it } from "vitest";

import { snapshotsAt } from "./playback-clock";

function scene(
  partial: Partial<Scene> & Pick<Scene, "id" | "startedAt">,
): Scene {
  return {
    actor: "main",
    scene: "thinking",
    targets: [],
    minDuration: 600,
    status: "done",
    sourceEvents: [],
    ...partial,
  };
}

const twoSceneTimeline: Scene[] = [
  scene({ id: "scene-1", startedAt: 0 }),
  scene({ id: "scene-2", startedAt: 600 }),
];

describe("snapshotsAt", () => {
  it("REQ-14: at t=0 the first scene is active", () => {
    const snapshots = snapshotsAt(twoSceneTimeline, 0);
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0]).toMatchObject({ id: "scene-1", status: "active" });
  });

  it("REQ-14: at t=600 the first is done and the second is active", () => {
    const snapshots = snapshotsAt(twoSceneTimeline, 600);
    expect(snapshots).toHaveLength(2);
    expect(snapshots).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "scene-1", status: "done" }),
        expect.objectContaining({ id: "scene-2", status: "active" }),
      ]),
    );
    expect(snapshots.find((s) => s.id === "scene-1")?.status).toBe("done");
    expect(snapshots.find((s) => s.id === "scene-2")?.status).toBe("active");
  });

  it("REQ-14: at t=599 the first scene stays active, not done", () => {
    const snapshots = snapshotsAt(twoSceneTimeline, 599);
    expect(snapshots).toEqual([
      expect.objectContaining({ id: "scene-1", status: "active" }),
    ]);
  });

  it("REQ-14: stored failed status is emitted unchanged at the terminal instant", () => {
    const failedTimeline: Scene[] = [
      scene({ id: "scene-fail", startedAt: 0, status: "failed" }),
    ];
    const snapshots = snapshotsAt(failedTimeline, 600);
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0]).toMatchObject({ id: "scene-fail", status: "failed" });
  });
});
