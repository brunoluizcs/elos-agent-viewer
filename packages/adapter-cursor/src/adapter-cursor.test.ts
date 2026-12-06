import { describe, expect, it } from "vitest";

import type { DomainEvent } from "@agent-viewer/domain";

import { parseCursorLine } from "./parse-cursor-line.js";

const syntheticLine = JSON.stringify({
  type: "assistant",
  id: "msg-1",
  timestamp: 1_700_000_000_000,
});

describe("@agent-viewer/adapter-cursor", () => {
  it("maps a synthetic Cursor-like JSON line to a DomainEvent", () => {
    const event = parseCursorLine(syntheticLine);

    expect(event).toEqual({
      id: "msg-1",
      kind: "ToolCall",
      at: 1_700_000_000_000,
      sourceType: "assistant",
      payload: {},
    } satisfies DomainEvent);
  });

  it("returns null for an unknown line without throwing", () => {
    expect(parseCursorLine("not json")).toBeNull();
    expect(parseCursorLine(JSON.stringify({ type: "assistant" }))).toBeNull();
    expect(parseCursorLine("")).toBeNull();
  });
});
