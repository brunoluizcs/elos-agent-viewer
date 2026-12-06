import type { Renderer, Scene, SceneChange } from "@agent-viewer/renderer-port";

export type SwimlaneRenderer = Renderer & {
  getSnapshots(): readonly Scene[];
  subscribe(listener: () => void): () => void;
};

/** Upserts scene snapshots by id and notifies React subscribers. */
export function createSwimlaneRenderer(): SwimlaneRenderer {
  const scenes = new Map<string, Scene>();
  const listeners = new Set<() => void>();
  let snapshots: readonly Scene[] = [];

  const publish = (): void => {
    snapshots = Array.from(scenes.values());
    for (const listener of listeners) {
      listener();
    }
  };

  return {
    render(change: SceneChange): void {
      scenes.set(change.id, change);
      publish();
    },
    getSnapshots(): readonly Scene[] {
      return snapshots;
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
