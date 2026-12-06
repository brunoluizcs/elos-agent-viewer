import type { DomainEvent, JsonObject, JsonValue } from "@agent-viewer/domain";

import type { AdapterLogEvent, AdapterLogger } from "./logger.js";

export type ParseCursorOptions = {
  readonly logger?: AdapterLogger;
};

const KNOWN_TYPES = new Set([
  "system",
  "user",
  "thinking",
  "assistant",
  "tool_call",
  "result",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function notify(
  logger: AdapterLogger | undefined,
  event: AdapterLogEvent,
): void {
  logger?.log(event);
}

function toJsonValue(value: unknown): JsonValue | undefined {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return value;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : undefined;
  }
  if (Array.isArray(value)) {
    const items: JsonValue[] = [];
    for (const item of value) {
      const converted = toJsonValue(item);
      if (converted !== undefined) {
        items.push(converted);
      }
    }
    return items;
  }
  if (isRecord(value)) {
    const obj: { [key: string]: JsonValue } = {};
    for (const [key, entry] of Object.entries(value)) {
      const converted = toJsonValue(entry);
      if (converted !== undefined) {
        obj[key] = converted;
      }
    }
    return obj;
  }
  return undefined;
}

function toPayload(record: Record<string, unknown>): JsonObject {
  const payload = toJsonValue(record);
  if (isRecord(payload)) {
    return payload;
  }
  return {};
}

function eventId(record: Record<string, unknown>): string {
  if (typeof record.id === "string" && record.id.length > 0) {
    return record.id;
  }
  if (typeof record.call_id === "string" && record.call_id.length > 0) {
    return record.call_id;
  }
  if (typeof record.session_id === "string" && record.session_id.length > 0) {
    return record.session_id;
  }
  return "event";
}

function eventAt(record: Record<string, unknown>): number {
  if (
    typeof record.timestamp_ms === "number" &&
    Number.isFinite(record.timestamp_ms)
  ) {
    return record.timestamp_ms;
  }
  if (
    typeof record.timestamp === "number" &&
    Number.isFinite(record.timestamp)
  ) {
    return record.timestamp;
  }
  return 0;
}

function stringField(
  record: Record<string, unknown> | undefined,
  key: string,
): string {
  if (!record) {
    return "";
  }
  const value = record[key];
  return typeof value === "string" ? value : "";
}

function parseArgs(value: unknown): Record<string, unknown> {
  if (isRecord(value)) {
    return value;
  }
  if (typeof value !== "string") {
    return {};
  }
  try {
    const parsed: unknown = JSON.parse(value);
    return isRecord(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function toolArgs(
  tool: Record<string, unknown>,
  key: string,
): Record<string, unknown> | undefined {
  const node = tool[key];
  if (!isRecord(node)) {
    return undefined;
  }
  return isRecord(node.args) ? node.args : node;
}

function assistantText(record: Record<string, unknown>): string {
  const message = isRecord(record.message) ? record.message : undefined;
  if (!message || !Array.isArray(message.content)) {
    return "";
  }
  const parts: string[] = [];
  for (const block of message.content) {
    if (isRecord(block) && typeof block.text === "string") {
      parts.push(block.text);
    }
  }
  return parts.join("");
}

function toolCallEvent(
  record: Record<string, unknown>,
  sourceType: string,
): DomainEvent {
  return {
    id: eventId(record),
    at: eventAt(record),
    kind: "ToolCall",
    sourceType,
    payload: toPayload(record),
  };
}

function subagentName(
  fn: Record<string, unknown>,
  args: Record<string, unknown>,
): string {
  const named = stringField(args, "name");
  if (named.length > 0) {
    return named;
  }
  const result = isRecord(fn.result) ? fn.result : undefined;
  const success =
    result && isRecord(result.success) ? result.success : undefined;
  const kindName = stringField(success, "subagent_type");
  if (kindName.length > 0) {
    return kindName;
  }
  const id = stringField(success, "subagent_id");
  if (id.length > 0) {
    return id;
  }
  return "subagent";
}

function mapToolCall(
  record: Record<string, unknown>,
  logger: AdapterLogger | undefined,
): DomainEvent {
  const id = eventId(record);
  const at = eventAt(record);
  const tool = isRecord(record.tool_call) ? record.tool_call : undefined;
  if (!tool) {
    notify(logger, { reason: "unknown-type", sourceType: "tool_call" });
    return toolCallEvent(record, "tool_call");
  }

  const read = toolArgs(tool, "readToolCall");
  if (read) {
    return { id, at, kind: "ReadingFile", path: stringField(read, "path") };
  }

  const shell = toolArgs(tool, "shellToolCall");
  if (shell) {
    return {
      id,
      at,
      kind: "RunningCommand",
      command: stringField(shell, "command"),
    };
  }

  const fn = isRecord(tool.function) ? tool.function : undefined;
  const name = fn ? stringField(fn, "name") : "";
  if (fn && name === "write") {
    const args = parseArgs(fn.arguments);
    const path = stringField(args, "file_path") || stringField(args, "path");
    return { id, at, kind: "EditingFile", path };
  }
  if (fn && name === "spawn_subagent") {
    const args = parseArgs(fn.arguments);
    const agentName = subagentName(fn, args);
    if (record.subtype === "completed") {
      return { id, at, kind: "SubagentFinished", name: agentName };
    }
    return { id, at, kind: "SubagentStarted", name: agentName };
  }

  const sourceType = name.length > 0 ? name : "tool_call";
  notify(logger, { reason: "unknown-type", sourceType });
  return toolCallEvent(record, sourceType);
}

function isFailedResult(record: Record<string, unknown>): boolean {
  if (record.is_error === true) {
    return true;
  }
  return typeof record.subtype === "string" && record.subtype !== "success";
}

function mapKnown(
  record: Record<string, unknown>,
  type: string,
  logger: AdapterLogger | undefined,
): DomainEvent {
  const id = eventId(record);
  const at = eventAt(record);

  if (type === "system") {
    if (record.subtype === "init" || record.subtype === undefined) {
      return { id, at, kind: "SessionStarted" };
    }
    notify(logger, { reason: "unknown-type", sourceType: "system" });
    return toolCallEvent(record, "system");
  }

  if (type === "user") {
    return toolCallEvent(record, "user");
  }

  if (type === "thinking") {
    return {
      id,
      at,
      kind: "Thinking",
      text: stringField(record, "text"),
    };
  }

  if (type === "assistant") {
    return { id, at, kind: "Thinking", text: assistantText(record) };
  }

  if (type === "tool_call") {
    return mapToolCall(record, logger);
  }

  const reason = typeof record.result === "string" ? record.result : "";
  if (isFailedResult(record)) {
    return { id, at, kind: "Failed", reason };
  }
  return { id, at, kind: "Finished" };
}

/**
 * Parses one JSONL line from a Cursor/Grok agent stream into a domain event.
 * Invalid JSON yields null. A valid object with an unmapped type yields ToolCall.
 */
export function parseCursorLine(
  line: string,
  options?: ParseCursorOptions,
): DomainEvent | null {
  if (line.trim().length === 0) {
    return null;
  }

  const logger = options?.logger;
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    notify(logger, { reason: "invalid-json" });
    return null;
  }

  if (
    !isRecord(parsed) ||
    typeof parsed.type !== "string" ||
    parsed.type.length === 0
  ) {
    notify(logger, { reason: "invalid-json" });
    return null;
  }

  if (!KNOWN_TYPES.has(parsed.type)) {
    notify(logger, { reason: "unknown-type", sourceType: parsed.type });
    return toolCallEvent(parsed, parsed.type);
  }

  return mapKnown(parsed, parsed.type, logger);
}
