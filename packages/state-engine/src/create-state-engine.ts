import type { DomainEvent } from "@agent-viewer/domain";
import type { Scene, SceneChange } from "@agent-viewer/renderer-port";

import type { Clock } from "./clock.js";
import { mapDomainKindToScene } from "./map-event-to-scene.js";

const DEFAULT_MIN_DURATION_MS = 600;

export type StateEngineOptions = {
  readonly clock: Clock;
  readonly minDurationMs?: number;
};

export type StateEngine = {
  ingest(event: DomainEvent): void;
  tick(): SceneChange[];
};

export function createStateEngine(options: StateEngineOptions): StateEngine {
  const minDurationMs = options.minDurationMs ?? DEFAULT_MIN_DURATION_MS;
  const queue: DomainEvent[] = [];
  let active: Scene | null = null;
  let nextSceneNumber = 1;

  function canOpenScene(now: number): boolean {
    if (active === null) {
      return true;
    }
    return now >= active.startedAt + active.minDuration;
  }

  return {
    ingest(event) {
      queue.push(event);
    },
    tick() {
      const emitted: SceneChange[] = [];

      while (queue.length > 0) {
        const now = options.clock.now();
        if (!canOpenScene(now)) {
          break;
        }

        const event = queue.shift();
        if (event === undefined) {
          break;
        }

        const mapped = mapDomainKindToScene(event);
        if (mapped === null) {
          // SessionStarted only establishes the default actor `main`.
          // Finished, Failed, and subagent events do not form a tool scene.
          continue;
        }

        const scene: Scene = {
          id: `scene-${nextSceneNumber}`,
          // ADR-0007: domain events have no actor id, so these scenes belong to main.
          actor: "main",
          scene: mapped.scene,
          targets: [...mapped.targets],
          startedAt: now,
          minDuration: minDurationMs,
          status: "active",
          sourceEvents: [event.id],
        };
        nextSceneNumber += 1;
        active = scene;
        emitted.push(scene);
      }

      return emitted;
    },
  };
}
