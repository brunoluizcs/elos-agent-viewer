import { describe, expect, it } from "vitest";

import type { DomainEvent, ReadingFileEvent, ToolCallEvent } from "./index.js";

function targetOf(event: ReadingFileEvent | ToolCallEvent): string {
  switch (event.kind) {
    case "ReadingFile":
      return event.path;
    case "ToolCall":
      return event.sourceType;
  }
}

function assertBareKindIsNotADomainEvent(): void {
  // @ts-expect-error — bare {kind:"nope"} is not assignable to DomainEvent
  const invalid: DomainEvent = { id: "x", kind: "nope", at: 0 };
  void invalid;
}

describe("@agent-viewer/domain", () => {
  it("narrows ReadingFile and ToolCall to different targets", () => {
    const reading: ReadingFileEvent = {
      id: "evt-read",
      kind: "ReadingFile",
      at: 1,
      path: "src/index.ts",
    };
    const tool: ToolCallEvent = {
      id: "evt-tool",
      kind: "ToolCall",
      at: 2,
      sourceType: "assistant",
      payload: {},
    };

    expect(targetOf(reading)).toBe("src/index.ts");
    expect(targetOf(tool)).toBe("assistant");
    expect(reading.kind).not.toBe(tool.kind);
  });

  it("rejects a free-form kind at compile time", () => {
    expect(assertBareKindIsNotADomainEvent).toBeTypeOf("function");
  });
});
