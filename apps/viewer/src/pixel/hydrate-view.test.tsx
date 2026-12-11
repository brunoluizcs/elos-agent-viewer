import type { Scene } from "@agent-viewer/renderer-port";
import { describe, expect, it } from "vitest";

import { hydrateScenes } from "./hydrate-view";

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

describe("hydrateScenes", () => {
  it("REQ-24: at 600ms keeps one scene per actor with placement station", () => {
    const hydrated = hydrateScenes(twoSceneTimeline, 600);
    expect(hydrated).toHaveLength(1);
    expect(hydrated[0]).toEqual({
      scene: expect.objectContaining({ id: "scene-2", status: "active" }),
      placement: "station",
    });
    expect(hydrated[0]?.scene).not.toHaveProperty("placement");
  });

  it("does not return earlier scenes for replay at a later instant", () => {
    const hydrated = hydrateScenes(twoSceneTimeline, 900);
    expect(hydrated).toHaveLength(1);
    expect(hydrated[0]?.scene.id).toBe("scene-2");
  });

  it("keeps one scene per actor when multiple actors are present", () => {
    const multiActor: Scene[] = [
      scene({ id: "main-1", actor: "main", startedAt: 0 }),
      scene({ id: "worker-1", actor: "worker-a", startedAt: 100 }),
    ];
    const hydrated = hydrateScenes(multiActor, 200);
    expect(hydrated).toHaveLength(2);
    const actors = hydrated.map((h) => h.scene.actor);
    expect(new Set(actors).size).toBe(2);
    for (const entry of hydrated) {
      expect(entry.placement).toBe("station");
    }
  });
});
