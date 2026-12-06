import type { DomainEvent } from "@agent-viewer/domain";

import {
  parseCursorLine,
  type ParseCursorOptions,
} from "./parse-cursor-line.js";

/** Parses a JSONL document into domain events, skipping blank lines. */
export function parseCursorJsonl(
  text: string,
  options?: ParseCursorOptions,
): DomainEvent[] {
  const events: DomainEvent[] = [];
  for (const line of text.split(/\n/)) {
    const event = parseCursorLine(line, options);
    if (event !== null) {
      events.push(event);
    }
  }
  return events;
}
