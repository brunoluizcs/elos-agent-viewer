import type { Scene } from "@agent-viewer/renderer-port";

/** Pixels per millisecond. V1 does not accept a prop override. */
export const PX_PER_MS = 0.1;

const MULTI_FILE_LABEL_AT = 4;

export type ActorLane = {
  readonly actor: string;
  readonly scenes: readonly Scene[];
};

export function blockLeftPx(startedAt: number): number {
  return startedAt * PX_PER_MS;
}

export function blockWidthPx(minDuration: number): number {
  return minDuration * PX_PER_MS;
}

export function timelineExtentPx(scenes: readonly Scene[]): number {
  let extent = 0;
  for (const scene of scenes) {
    const end = blockLeftPx(scene.startedAt) + blockWidthPx(scene.minDuration);
    if (end > extent) {
      extent = end;
    }
  }
  return extent;
}

/** Short block caption: one target, a joined pair, or an N-files count. */
export function blockLabel(scene: string, targets: readonly string[]): string {
  if (targets.length >= MULTI_FILE_LABEL_AT) {
    return `${targets.length} files`;
  }
  if (targets.length > 1) {
    return targets.join(", ");
  }
  const only = targets[0];
  if (only !== undefined) {
    return only;
  }
  return scene;
}

export function lanesForScenes(scenes: readonly Scene[]): readonly ActorLane[] {
  const grouped = new Map<string, Scene[]>();
  for (const scene of scenes) {
    const lane = grouped.get(scene.actor);
    if (lane) {
      lane.push(scene);
    } else {
      grouped.set(scene.actor, [scene]);
    }
  }

  const actors = [...grouped.keys()].sort(compareActors);
  return actors.map((actor) => {
    const lane = grouped.get(actor) ?? [];
    return {
      actor,
      scenes: [...lane].sort(compareScenes),
    };
  });
}

function compareActors(left: string, right: string): number {
  if (left === "main") {
    return -1;
  }
  if (right === "main") {
    return 1;
  }
  return left.localeCompare(right);
}

function compareScenes(left: Scene, right: Scene): number {
  if (left.startedAt !== right.startedAt) {
    return left.startedAt - right.startedAt;
  }
  if (left.id < right.id) {
    return -1;
  }
  if (left.id > right.id) {
    return 1;
  }
  return 0;
}
