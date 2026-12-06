import { describe, expect, it } from "vitest";

import type { DomainEvent } from "@agent-viewer/domain";

import {
  parseCursorJsonl,
  parseCursorLine,
  type AdapterLogEvent,
  type AdapterLogger,
} from "./index.js";

const syntheticAssistant = JSON.stringify({
  type: "assistant",
  id: "msg-1",
  timestamp: 1_700_000_000_000,
});

function loggerOf(calls: AdapterLogEvent[]): AdapterLogger {
  return {
    log(event) {
      calls.push(event);
    },
  };
}

describe("@agent-viewer/adapter-cursor", () => {
  it("maps an assistant line to Thinking", () => {
    const event = parseCursorLine(syntheticAssistant);

    expect(event).toEqual({
      id: "msg-1",
      kind: "Thinking",
      at: 1_700_000_000_000,
      text: "",
    } satisfies DomainEvent);
  });

  it("returns null for invalid JSON and logs when a logger is injected", () => {
    const calls: AdapterLogEvent[] = [];

    expect(parseCursorLine("not json", { logger: loggerOf(calls) })).toBeNull();
    expect(parseCursorLine("", { logger: loggerOf(calls) })).toBeNull();
    expect(parseCursorLine("42", { logger: loggerOf(calls) })).toBeNull();
    expect(calls).toEqual([
      { reason: "invalid-json" },
      { reason: "invalid-json" },
    ]);
  });

  it("maps an unknown type to ToolCall and keeps the original type", () => {
    const calls: AdapterLogEvent[] = [];
    const line = JSON.stringify({
      type: "mystery",
      id: "u1",
      timestamp: 5,
      extra: true,
    });

    const event = parseCursorLine(line, { logger: loggerOf(calls) });

    expect(event).toEqual({
      id: "u1",
      at: 5,
      kind: "ToolCall",
      sourceType: "mystery",
      payload: { type: "mystery", id: "u1", timestamp: 5, extra: true },
    } satisfies DomainEvent);
    expect(calls).toEqual([{ reason: "unknown-type", sourceType: "mystery" }]);
  });

  it("does not throw when no logger is injected", () => {
    expect(() => parseCursorLine("not json")).not.toThrow();
    expect(() =>
      parseCursorLine(JSON.stringify({ type: "mystery", id: "u2" })),
    ).not.toThrow();
  });

  it("maps captured tool and result shapes", () => {
    expect(
      parseCursorLine(
        JSON.stringify({
          type: "system",
          subtype: "init",
          session_id: "s1",
        }),
      ),
    ).toMatchObject({ kind: "SessionStarted", id: "s1" });

    expect(
      parseCursorLine(
        JSON.stringify({
          type: "tool_call",
          subtype: "completed",
          call_id: "read-1",
          timestamp_ms: 10,
          tool_call: { readToolCall: { args: { path: "./note.txt" } } },
        }),
      ),
    ).toEqual({
      id: "read-1",
      at: 10,
      kind: "ReadingFile",
      path: "./note.txt",
    } satisfies DomainEvent);

    expect(
      parseCursorLine(
        JSON.stringify({
          type: "tool_call",
          subtype: "completed",
          call_id: "edit-1",
          tool_call: {
            function: {
              name: "write",
              arguments: JSON.stringify({ file_path: "./hello.txt" }),
            },
          },
        }),
      ),
    ).toMatchObject({ kind: "EditingFile", path: "./hello.txt" });

    expect(
      parseCursorLine(
        JSON.stringify({
          type: "tool_call",
          subtype: "completed",
          call_id: "sh-1",
          tool_call: {
            shellToolCall: { args: { command: "node --test hello.test.mjs" } },
          },
        }),
      ),
    ).toMatchObject({
      kind: "RunningCommand",
      command: "node --test hello.test.mjs",
    });

    expect(
      parseCursorLine(
        JSON.stringify({
          type: "tool_call",
          subtype: "started",
          call_id: "sub-1",
          tool_call: {
            function: { name: "spawn_subagent", arguments: "{}" },
          },
        }),
      ),
    ).toMatchObject({ kind: "SubagentStarted", name: "subagent" });

    expect(
      parseCursorLine(
        JSON.stringify({
          type: "tool_call",
          subtype: "completed",
          call_id: "sub-2",
          tool_call: {
            function: {
              name: "spawn_subagent",
              arguments: "{}",
              result: { success: { subagent_type: "general-purpose" } },
            },
          },
        }),
      ),
    ).toMatchObject({ kind: "SubagentFinished", name: "general-purpose" });

    expect(
      parseCursorLine(
        JSON.stringify({
          type: "result",
          subtype: "error",
          is_error: true,
          result: "max turns reached",
          session_id: "s1",
        }),
      ),
    ).toEqual({
      id: "s1",
      at: 0,
      kind: "Failed",
      reason: "max turns reached",
    } satisfies DomainEvent);

    expect(
      parseCursorLine(
        JSON.stringify({
          type: "result",
          subtype: "success",
          session_id: "s1",
        }),
      ),
    ).toMatchObject({ kind: "Finished" });
  });

  it("parses JSONL line by line and skips blanks", () => {
    const text = [
      JSON.stringify({ type: "system", subtype: "init", session_id: "s1" }),
      "",
      "not json",
      JSON.stringify({ type: "mystery", id: "u3" }),
    ].join("\n");
    const calls: AdapterLogEvent[] = [];

    const events = parseCursorJsonl(text, { logger: loggerOf(calls) });

    expect(events.map((event) => event.kind)).toEqual([
      "SessionStarted",
      "ToolCall",
    ]);
    expect(calls.map((call) => call.reason)).toEqual([
      "invalid-json",
      "unknown-type",
    ]);
  });
});
