function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function assistantText(value: Record<string, unknown>): string {
  const message = isRecord(value.message) ? value.message : undefined;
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

type ParsedLine = {
  readonly raw: string;
  readonly value: Record<string, unknown> | undefined;
};

function parseLine(raw: string): ParsedLine {
  try {
    const value: unknown = JSON.parse(raw);
    return { raw, value: isRecord(value) ? value : undefined };
  } catch {
    return { raw, value: undefined };
  }
}

function isThinkingDelta(value: Record<string, unknown> | undefined): boolean {
  return value?.type === "thinking" && value.subtype === "delta";
}

function isAssistant(value: Record<string, unknown> | undefined): boolean {
  return value?.type === "assistant";
}

/**
 * A partial assistant run is timestamped fragments followed by one full message
 * whose text is exactly those fragments joined.
 */
function isCoalescedAssistantRun(
  lines: readonly ParsedLine[],
  start: number,
  end: number,
): boolean {
  const parts: string[] = [];
  for (let index = start; index < end; index += 1) {
    const value = lines[index]?.value;
    if (!value || typeof value.timestamp_ms !== "number") {
      return false;
    }
    parts.push(assistantText(value));
  }

  const last = lines[end]?.value;
  if (!last || typeof last.timestamp_ms === "number") {
    return false;
  }
  return assistantText(last) === parts.join("");
}

/**
 * Drops thinking deltas and assistant fragments that are already contained in
 * the following full assistant message. Lone messages are kept.
 */
export function stabilizePartialLines(textLines: readonly string[]): string[] {
  const lines = textLines.map(parseLine);
  const drop = new Set<number>();

  for (let index = 0; index < lines.length; index += 1) {
    if (isThinkingDelta(lines[index]?.value)) {
      drop.add(index);
    }
  }

  let index = 0;
  while (index < lines.length) {
    if (!isAssistant(lines[index]?.value)) {
      index += 1;
      continue;
    }

    let end = index;
    while (end + 1 < lines.length && isAssistant(lines[end + 1]?.value)) {
      end += 1;
    }

    if (end > index && isCoalescedAssistantRun(lines, index, end)) {
      for (let fragment = index; fragment < end; fragment += 1) {
        drop.add(fragment);
      }
    }

    index = end + 1;
  }

  return lines
    .filter((_, lineIndex) => !drop.has(lineIndex))
    .map((line) => line.raw);
}
