import type { Scene } from "@agent-viewer/renderer-port";

import { snapshotsAt } from "./playback-clock";

export type HydratedScene = {
  readonly scene: Scene;
  readonly placement: "station";
};

/**
 * Builds the scene list a newly mounted renderer should receive at `timeMs`.
 * Does not return earlier scenes for replay; one entry per actor at the latest instant.
 */
export function hydrateScenes(
  scenes: readonly Scene[],
  timeMs: number,
): HydratedScene[] {
  const snapshots = snapshotsAt(scenes, timeMs);
  const latestByActor = new Map<string, Scene>();

  for (const snapshot of snapshots) {
    const existing = latestByActor.get(snapshot.actor);
    if (existing === undefined || snapshot.startedAt > existing.startedAt) {
      latestByActor.set(snapshot.actor, snapshot);
    }
  }

  return [...latestByActor.values()].map((scene) => ({
    scene,
    placement: "station" as const,
  }));
}
