import type { DomainEvent } from "@agent-viewer/domain";
import type { Scene, SceneChange } from "@agent-viewer/renderer-port";

import {
  MAIN_ACTOR,
  addActor,
  createActorRoster,
  removeActor,
  rosterHas,
  shouldSynthesizeThinking,
  type ActorRoster,
} from "./actors.js";
import type { Clock } from "./clock.js";
import {
  coalesceLeadingSameKindAndActor,
  type CoalescedEventGroup,
} from "./coalesce.js";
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
  const active = new Map<string, Scene>();
  let roster: ActorRoster = createActorRoster();
  let sessionClosed = false;
  let nextSceneNumber = 1;

  function nextId(): string {
    const id = `scene-${nextSceneNumber}`;
    nextSceneNumber += 1;
    return id;
  }

  function canOpenScene(scene: Scene | null, now: number): boolean {
    if (scene === null) {
      return true;
    }
    return now >= scene.startedAt + scene.minDuration;
  }

  function withStatus(scene: Scene, status: Scene["status"]): Scene {
    return { ...scene, status };
  }

  function seal(actorId: string, status: "done" | "failed"): Scene | null {
    const current = active.get(actorId);
    if (current === undefined || current.status !== "active") {
      return null;
    }
    const closed = withStatus(current, status);
    active.delete(actorId);
    return closed;
  }

  function placeScene(
    actorId: string,
    sceneKind: string,
    targets: readonly string[],
    sourceEvents: readonly string[],
    now: number,
  ): Scene {
    const scene: Scene = {
      id: nextId(),
      actor: actorId,
      scene: sceneKind,
      targets: [...targets],
      startedAt: now,
      minDuration: minDurationMs,
      status: "active",
      sourceEvents: [...sourceEvents],
    };
    active.set(actorId, scene);
    return scene;
  }

  function placeMainScene(
    group: CoalescedEventGroup,
    now: number,
    emitted: SceneChange[],
  ): void {
    const done = seal(MAIN_ACTOR, "done");
    if (done !== null) {
      emitted.push(done);
    }
    // ADR-0007: tool/thinking/read/edit/command/tool_call scenes belong to main.
    emitted.push(
      placeScene(
        MAIN_ACTOR,
        group.scene,
        group.targets,
        group.events.map((event) => event.id),
        now,
      ),
    );
  }

  function startSubagent(
    event: Extract<DomainEvent, { kind: "SubagentStarted" }>,
    now: number,
    emitted: SceneChange[],
  ): void {
    if (sessionClosed) {
      return;
    }
    const next = addActor(roster, event.name);
    if (next === roster) {
      return;
    }
    roster = next;
    emitted.push(placeScene(event.name, "thinking", [], [event.id], now));
  }

  function finishSubagent(name: string, emitted: SceneChange[]): void {
    if (name === MAIN_ACTOR || !rosterHas(roster, name)) {
      return;
    }
    const done = seal(name, "done");
    if (done !== null) {
      emitted.push(done);
    }
    roster = removeActor(roster, name);
  }

  function closeSession(
    status: "done" | "failed",
    emitted: SceneChange[],
  ): void {
    if (sessionClosed) {
      return;
    }
    // Finished ends every open lane as done. Failed is a session failure,
    // so every still-open lane, including main, ends as failed.
    for (const actorId of roster.order) {
      const closed = seal(actorId, status);
      if (closed !== null) {
        emitted.push(closed);
      }
    }
    sessionClosed = true;
    for (const actorId of [...roster.order]) {
      if (actorId !== MAIN_ACTOR) {
        roster = removeActor(roster, actorId);
      }
    }
  }

  function applyControl(
    event: DomainEvent,
    now: number,
    emitted: SceneChange[],
  ): void {
    switch (event.kind) {
      case "SessionStarted":
        return;
      case "SubagentStarted":
        startSubagent(event, now, emitted);
        return;
      case "SubagentFinished":
        finishSubagent(event.name, emitted);
        return;
      case "Finished":
        closeSession("done", emitted);
        return;
      case "Failed":
        closeSession("failed", emitted);
        return;
      default:
        return;
    }
  }

  function isControl(event: DomainEvent): boolean {
    return (
      event.kind === "SessionStarted" ||
      event.kind === "SubagentStarted" ||
      event.kind === "SubagentFinished" ||
      event.kind === "Finished" ||
      event.kind === "Failed"
    );
  }

  function fillIdle(now: number, emitted: SceneChange[]): void {
    if (sessionClosed) {
      return;
    }
    for (const actorId of roster.order) {
      const current = active.get(actorId);
      const elapsed =
        current !== undefined && now >= current.startedAt + current.minDuration;
      const replacementQueued =
        actorId === MAIN_ACTOR &&
        queue.length > 0 &&
        mapDomainKindToScene(queue[0]!) !== null;
      if (
        !shouldSynthesizeThinking({
          activeScene: current?.scene ?? null,
          minDurationElapsed: elapsed,
          replacementQueued,
        })
      ) {
        continue;
      }
      const done = seal(actorId, "done");
      if (done !== null) {
        emitted.push(done);
      }
      // Gap Thinking has no domain Thinking event (empty sourceEvents).
      emitted.push(placeScene(actorId, "thinking", [], [], now));
    }
  }

  return {
    ingest(event) {
      queue.push(event);
    },
    tick() {
      const emitted: SceneChange[] = [];

      while (queue.length > 0) {
        const head = queue[0]!;
        const now = options.clock.now();

        if (isControl(head)) {
          queue.shift();
          applyControl(head, now, emitted);
          continue;
        }

        if (sessionClosed) {
          queue.shift();
          continue;
        }

        const current = active.get(MAIN_ACTOR) ?? null;
        if (!canOpenScene(current, now)) {
          break;
        }

        const group = coalesceLeadingSameKindAndActor(queue);
        if (group === null) {
          break;
        }

        for (let i = 0; i < group.events.length; i++) {
          queue.shift();
        }
        placeMainScene(group, now, emitted);
      }

      fillIdle(options.clock.now(), emitted);
      return emitted;
    },
  };
}
