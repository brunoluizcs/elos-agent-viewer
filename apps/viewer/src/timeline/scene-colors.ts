import type { SceneStatus } from "@agent-viewer/renderer-port";

const SCENE_COLOR_CLASS: Readonly<Record<string, string>> = {
  thinking: "scene-thinking",
  reading_file: "scene-reading",
  editing_file: "scene-editing",
  running_command: "scene-command",
  tool_call: "scene-tool",
};

const NEUTRAL_CLASS = "scene-neutral";
const COMMAND_SUCCESS_CLASS = "scene-command-success";
const COMMAND_FAILURE_CLASS = "scene-command-failure";

/** CSS class for a scene kind. Terminal commands override the base color. */
export function colorClassForScene(scene: string, status: SceneStatus): string {
  if (scene === "running_command" && status === "done") {
    return COMMAND_SUCCESS_CLASS;
  }
  if (scene === "running_command" && status === "failed") {
    return COMMAND_FAILURE_CLASS;
  }
  return SCENE_COLOR_CLASS[scene] ?? NEUTRAL_CLASS;
}
