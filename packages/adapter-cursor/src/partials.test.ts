import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { parseCursorJsonl } from "./parse-cursor-jsonl.js";
import { stabilizePartialLines } from "./partials.js";

const partialFixture = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../fixtures/read.partial.jsonl",
);

function assistantLine(text: string, timestamp?: number): string {
  return JSON.stringify({
    type: "assistant",
    ...(timestamp === undefined ? {} : { timestamp_ms: timestamp }),
    message: { role: "assistant", content: [{ type: "text", text }] },
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function partialLineCount(text: string): number {
  let count = 0;
  for (const line of text.split(/\n/)) {
    if (line.trim().length === 0) {
      continue;
    }
    const event: unknown = JSON.parse(line);
    if (!isRecord(event)) {
      continue;
    }
    if (event.type === "thinking" && event.subtype === "delta") {
      count += 1;
    } else if (
      event.type === "assistant" &&
      typeof event.timestamp_ms === "number"
    ) {
      count += 1;
    }
  }
  return count;
}

describe("partial stream stabilization", () => {
  it("keeps one assistant message and drops thinking deltas", () => {
    const lines = [
      assistantLine("Hel", 1),
      assistantLine("lo", 2),
      assistantLine("Hello"),
      JSON.stringify({ type: "thinking", subtype: "delta", text: "a" }),
      JSON.stringify({ type: "thinking", subtype: "completed", text: "" }),
      assistantLine("done", 9),
    ];

    expect(stabilizePartialLines(lines)).toEqual([
      assistantLine("Hello"),
      JSON.stringify({ type: "thinking", subtype: "completed", text: "" }),
      assistantLine("done", 9),
    ]);
  });

  it("emits no more text events than partial lines in read.partial.jsonl", () => {
    const text = readFileSync(partialFixture, "utf8");
    const partials = partialLineCount(text);
    const textEvents = parseCursorJsonl(text).filter(
      (event) => event.kind === "Thinking",
    );

    expect(partials).toBeGreaterThan(0);
    expect(textEvents.length).toBeLessThanOrEqual(partials);
    expect(textEvents.length).toBeLessThan(partials);
  });
});
