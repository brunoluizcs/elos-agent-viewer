import type { DomainEvent } from "@agent-viewer/domain";

import { mapDomainKindToScene } from "./map-event-to-scene.js";

/** V1: tool/read events without actorId belong to main (ADR-0007). */
export function actorForDomainEvent(event: DomainEvent): string {
  void event;
  return "main";
}

export type CoalescedEventGroup = {
  readonly events: readonly DomainEvent[];
  readonly scene: string;
  readonly targets: readonly string[];
};

/**
 * From the front of `pending`, take consecutive events with the same domain kind
 * and actor that map to the same scene. `pending[0]` must be scene-forming.
 */
export function coalesceLeadingSameKindAndActor(
  pending: readonly DomainEvent[],
): CoalescedEventGroup | null {
  if (pending.length === 0) {
    return null;
  }

  const first = pending[0];
  const firstMapped = mapDomainKindToScene(first);
  if (firstMapped === null) {
    return null;
  }

  const kind = first.kind;
  const actor = actorForDomainEvent(first);
  const events: DomainEvent[] = [first];
  const targets: string[] = [...firstMapped.targets];

  for (let i = 1; i < pending.length; i++) {
    const event = pending[i];
    if (event.kind !== kind) {
      break;
    }
    if (actorForDomainEvent(event) !== actor) {
      break;
    }
    const mapped = mapDomainKindToScene(event);
    if (mapped === null || mapped.scene !== firstMapped.scene) {
      break;
    }
    events.push(event);
    targets.push(...mapped.targets);
  }

  return {
    events,
    scene: firstMapped.scene,
    targets,
  };
}
