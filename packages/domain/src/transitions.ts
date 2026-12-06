import type { DomainEventKind } from "./events.js";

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

/** Returns whether `from` may be followed by `to` in a domain event sequence. */
export function canTransition(
  from: DomainEventKind,
  to: DomainEventKind,
): boolean {
  return ALLOWED[from].includes(to);
}
