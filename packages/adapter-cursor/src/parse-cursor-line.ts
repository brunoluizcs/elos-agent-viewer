import type { DomainEvent } from "@agent-viewer/domain";

type CursorLineShape = {
  type?: unknown;
  id?: unknown;
  timestamp?: unknown;
};

function isCursorLineShape(value: unknown): value is CursorLineShape {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Parses one JSONL line from a Cursor agent stream into a domain event, or null when unrecognized.
 * Bridge: every recognized line is a ToolCall until explicit kind mapping lands.
 */
export function parseCursorLine(line: string): DomainEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    return null;
  }

  if (!isCursorLineShape(parsed)) {
    return null;
  }

  const { type, id, timestamp } = parsed;

  if (
    typeof type !== "string" ||
    typeof id !== "string" ||
    typeof timestamp !== "number"
  ) {
    return null;
  }

  return {
    id,
    kind: "ToolCall",
    at: timestamp,
    sourceType: type,
    payload: {},
  };
}
