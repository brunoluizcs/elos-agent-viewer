/**
 * Actor lanes for the scene engine.
 *
 * ADR-0007: Thinking, ReadingFile, EditingFile, RunningCommand, and ToolCall
 * have no per-event actor id, so those scenes always belong to `main`.
 * SubagentStarted / SubagentFinished only add or remove other lanes.
 * A live subagent shows Thinking until SubagentFinished; this module tracks
 * membership, and the engine emits the scenes.
 *
 * Idle Thinking is synthetic. The stream had no Thinking event, so the
 * engine records that scene with an empty `sourceEvents` list.
 */

export const MAIN_ACTOR = "main";

export type ActorRoster = {
  /** `main` stays at index 0 for the life of the roster. */
  readonly order: readonly string[];
};

export function createActorRoster(): ActorRoster {
  return { order: [MAIN_ACTOR] };
}

export function rosterHas(roster: ActorRoster, actorId: string): boolean {
  return roster.order.includes(actorId);
}

/** Adds a subagent lane. `main` and names already present are unchanged. */
export function addActor(roster: ActorRoster, name: string): ActorRoster {
  if (name === MAIN_ACTOR || roster.order.includes(name)) {
    return roster;
  }
  return { order: [...roster.order, name] };
}

/** Removes a subagent lane. `main` cannot be removed. */
export function removeActor(roster: ActorRoster, name: string): ActorRoster {
  if (name === MAIN_ACTOR || !roster.order.includes(name)) {
    return roster;
  }
  return { order: roster.order.filter((id) => id !== name) };
}

/**
 * A tool or command scene whose minimum time has elapsed, with no queued
 * replacement, is a gap. The engine seals it `done` and opens Thinking.
 * Thinking is already the idle scene, so it is not replaced by another one.
 */
export function shouldSynthesizeThinking(input: {
  readonly activeScene: string | null;
  readonly minDurationElapsed: boolean;
  readonly replacementQueued: boolean;
}): boolean {
  if (input.replacementQueued || input.activeScene === null) {
    return false;
  }
  if (input.activeScene === "thinking") {
    return false;
  }
  return input.minDurationElapsed;
}
