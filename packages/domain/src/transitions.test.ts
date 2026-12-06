import { describe, expect, it } from "vitest";

import {
  DOMAIN_EVENT_KINDS,
  canTransition,
  type DomainEventKind,
} from "./index.js";

const ALLOWED: Record<DomainEventKind, readonly DomainEventKind[]> = {
  SessionStarted: ["Thinking", "ReadingFile", "ToolCall"],
  Thinking: [
    "ReadingFile",
    "EditingFile",
    "RunningCommand",
    "ToolCall",
    "SubagentStarted",
    "Finished",
    "Failed",
  ],
  ReadingFile: [
    "Thinking",
    "ReadingFile",
    "EditingFile",
    "RunningCommand",
    "ToolCall",
    "Finished",
    "Failed",
  ],
  EditingFile: ["Thinking", "RunningCommand", "ToolCall", "Finished", "Failed"],
  RunningCommand: ["Thinking", "ToolCall", "Finished", "Failed"],
  SubagentStarted: ["Thinking", "ReadingFile", "ToolCall", "SubagentFinished"],
  SubagentFinished: ["Thinking", "ToolCall", "Finished", "Failed"],
  ToolCall: [
    "Thinking",
    "ReadingFile",
    "EditingFile",
    "RunningCommand",
    "ToolCall",
    "Finished",
    "Failed",
  ],
  Finished: [],
  Failed: [],
};

describe("canTransition", () => {
  it("allows Thinking to move to ReadingFile", () => {
    expect(canTransition("Thinking", "ReadingFile")).toBe(true);
  });

  it("forbids leaving a terminal kind", () => {
    expect(canTransition("Finished", "ReadingFile")).toBe(false);
    expect(canTransition("Failed", "Thinking")).toBe(false);
  });

  it("allows only the encoded kind pairs", () => {
    for (const from of DOMAIN_EVENT_KINDS) {
      for (const to of DOMAIN_EVENT_KINDS) {
        expect(canTransition(from, to)).toBe(ALLOWED[from].includes(to));
      }
    }
  });
});
