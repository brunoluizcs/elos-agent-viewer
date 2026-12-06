/** JSON value stored on a domain event after the adapter narrows CLI input. */
export type JsonPrimitive = string | number | boolean | null;

export type JsonValue =
  JsonPrimitive | readonly JsonValue[] | { readonly [key: string]: JsonValue };

export type JsonObject = { readonly [key: string]: JsonValue };

type DomainEventBase = {
  readonly id: string;
  readonly at: number;
};

export type SessionStartedEvent = DomainEventBase & {
  readonly kind: "SessionStarted";
};

export type ThinkingEvent = DomainEventBase & {
  readonly kind: "Thinking";
  readonly text: string;
};

export type ReadingFileEvent = DomainEventBase & {
  readonly kind: "ReadingFile";
  readonly path: string;
};

export type EditingFileEvent = DomainEventBase & {
  readonly kind: "EditingFile";
  readonly path: string;
};

export type RunningCommandEvent = DomainEventBase & {
  readonly kind: "RunningCommand";
  readonly command: string;
};

export type SubagentStartedEvent = DomainEventBase & {
  readonly kind: "SubagentStarted";
  readonly name: string;
};

export type SubagentFinishedEvent = DomainEventBase & {
  readonly kind: "SubagentFinished";
  readonly name: string;
};

export type ToolCallEvent = DomainEventBase & {
  readonly kind: "ToolCall";
  /** Original CLI event type, preserved for mapped and unmapped lines. */
  readonly sourceType: string;
  readonly payload: JsonObject;
};

export type FinishedEvent = DomainEventBase & {
  readonly kind: "Finished";
};

export type FailedEvent = DomainEventBase & {
  readonly kind: "Failed";
  readonly reason: string;
};

export type DomainEvent =
  | SessionStartedEvent
  | ThinkingEvent
  | ReadingFileEvent
  | EditingFileEvent
  | RunningCommandEvent
  | SubagentStartedEvent
  | SubagentFinishedEvent
  | ToolCallEvent
  | FinishedEvent
  | FailedEvent;

export type DomainEventKind = DomainEvent["kind"];

export const DOMAIN_EVENT_KINDS = [
  "SessionStarted",
  "Thinking",
  "ReadingFile",
  "EditingFile",
  "RunningCommand",
  "SubagentStarted",
  "SubagentFinished",
  "ToolCall",
  "Finished",
  "Failed",
] as const satisfies readonly DomainEventKind[];
