import type { Scene } from "@agent-viewer/renderer-port";

function terminalAt(
  scene: Scene,
  nextSameActorStartedAt: number | undefined,
): number {
  const byDuration = scene.startedAt + scene.minDuration;
  if (nextSameActorStartedAt === undefined) {
    return byDuration;
  }
  return Math.min(byDuration, nextSameActorStartedAt);
}

/** Scenes grouped by actor, each list sorted by `startedAt`. */
function scenesByActor(scenes: readonly Scene[]): Map<string, Scene[]> {
  const map = new Map<string, Scene[]>();
  for (const scene of scenes) {
    const list = map.get(scene.actor) ?? [];
    list.push(scene);
    map.set(scene.actor, list);
  }
  for (const list of map.values()) {
    list.sort((a, b) => a.startedAt - b.startedAt);
  }
  return map;
}

/**
 * Returns the `Scene` snapshots that should be visible at `timeMs` for fixture playback.
 * A scene is active until its terminal, then keeps its stored status until the next
 * same-actor scene reaches its own terminal. Does not use the wall clock.
 */
export function snapshotsAt(scenes: readonly Scene[], timeMs: number): Scene[] {
  const byActor = scenesByActor(scenes);
  const result: Scene[] = [];

  for (const ordered of byActor.values()) {
    for (let i = 0; i < ordered.length; i += 1) {
      const scene = ordered[i];
      if (scene === undefined) {
        continue;
      }
      const next = ordered[i + 1];
      const afterNext = ordered[i + 2];
      const terminal = terminalAt(scene, next?.startedAt);
      const nextTerminal =
        next === undefined
          ? Number.POSITIVE_INFINITY
          : terminalAt(next, afterNext?.startedAt);

      if (timeMs < scene.startedAt) {
        continue;
      }

      if (timeMs < terminal) {
        result.push({ ...scene, status: "active" });
        continue;
      }

      if (timeMs < nextTerminal) {
        result.push({ ...scene, status: scene.status });
      }
    }
  }

  return result;
}
