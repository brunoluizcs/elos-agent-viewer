import type { DomainEvent } from "@agent-viewer/domain";

export type SceneMapping = {
  readonly scene: string;
  readonly targets: readonly string[];
};

/**
 * Maps a domain kind onto a scene id and targets.
 * Session start, subagent lanes, and terminal kinds do not form a tool scene.
 */
export function mapDomainKindToScene(event: DomainEvent): SceneMapping | null {
  switch (event.kind) {
    case "Thinking":
      return { scene: "thinking", targets: [] };
    case "ReadingFile":
      return { scene: "reading_file", targets: [event.path] };
    case "EditingFile":
      return { scene: "editing_file", targets: [event.path] };
    case "RunningCommand":
      return { scene: "running_command", targets: [event.command] };
    case "ToolCall":
      return { scene: "tool_call", targets: [event.sourceType] };
    case "SessionStarted":
    case "SubagentStarted":
    case "SubagentFinished":
    case "Finished":
    case "Failed":
      return null;
    default: {
      const unreachable: never = event;
      return unreachable;
    }
  }
}
