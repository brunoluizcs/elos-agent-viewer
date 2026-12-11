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

  it("REQ-29: at 600.1 the scene at 0 is done and the scene at 600 is active", () => {
    const snapshots = snapshotsAt(twoSceneTimeline, 600.1);
    expect(snapshots).toHaveLength(2);
    expect(snapshots.find((s) => s.id === "scene-1")).toMatchObject({
      id: "scene-1",
      status: "done",
    });
    expect(snapshots.find((s) => s.id === "scene-2")).toMatchObject({
      id: "scene-2",
      status: "active",
    });
  });

  it("REQ-29: a stored failed scene at 0 stays failed at 600.1 while the next scene is active", () => {
    const failedThenNext: Scene[] = [
      scene({ id: "scene-fail", startedAt: 0, status: "failed" }),
      scene({ id: "scene-next", startedAt: 600 }),
    ];
    const snapshots = snapshotsAt(failedThenNext, 600.1);
    expect(snapshots).toHaveLength(2);
    expect(snapshots.find((s) => s.id === "scene-fail")).toMatchObject({
      id: "scene-fail",
      status: "failed",
    });
    expect(snapshots.find((s) => s.id === "scene-next")).toMatchObject({
      id: "scene-next",
      status: "active",
    });
  });

  it("REQ-29: at 1200.1 the scene at 0 is absent, the scene at 600 keeps its stored status, and the scene at 1200 is active", () => {
    const threeSceneTimeline: Scene[] = [
      scene({ id: "scene-0", startedAt: 0, status: "done" }),
      scene({ id: "scene-600", startedAt: 600, status: "failed" }),
      scene({ id: "scene-1200", startedAt: 1200, status: "done" }),
    ];
    const snapshots = snapshotsAt(threeSceneTimeline, 1200.1);
    expect(snapshots).toHaveLength(2);
    expect(snapshots.find((s) => s.id === "scene-0")).toBeUndefined();
    expect(snapshots.find((s) => s.id === "scene-600")).toMatchObject({
      id: "scene-600",
      status: "failed",
    });
    expect(snapshots.find((s) => s.id === "scene-1200")).toMatchObject({
      id: "scene-1200",
      status: "active",
    });
  });
});
