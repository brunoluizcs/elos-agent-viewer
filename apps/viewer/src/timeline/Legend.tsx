import type { SceneStatus } from "@agent-viewer/renderer-port";

import { colorClassForScene } from "./scene-colors";

const LEGEND_ENTRIES: readonly {
  readonly label: string;
  readonly scene: string;
  readonly status: SceneStatus;
}[] = [
  { label: "Thinking", scene: "thinking", status: "done" },
  { label: "Reading file", scene: "reading_file", status: "done" },
  { label: "Editing file", scene: "editing_file", status: "done" },
  { label: "Running command", scene: "running_command", status: "active" },
  { label: "Tool call", scene: "tool_call", status: "done" },
  { label: "Neutral", scene: "unknown", status: "done" },
  { label: "Command succeeded", scene: "running_command", status: "done" },
  { label: "Command failed", scene: "running_command", status: "failed" },
];

const LIST_STYLE = {
  display: "flex",
  flexWrap: "wrap",
  gap: "0.75rem 1rem",
  margin: 0,
  padding: 0,
  listStyle: "none",
} as const;

const SWATCH_STYLE = {
  display: "inline-block",
  width: "0.75rem",
  height: "0.75rem",
  marginRight: "0.4rem",
  verticalAlign: "middle",
  borderRadius: "0.125rem",
  boxShadow: "inset 0 0 0 1px rgba(0, 0, 0, 0.15)",
} as const;

export function Legend() {
  return (
    <ul aria-label="Scene legend" style={LIST_STYLE}>
      {LEGEND_ENTRIES.map((entry) => (
        <li key={entry.label}>
          <span
            aria-hidden="true"
            className={colorClassForScene(entry.scene, entry.status)}
            style={SWATCH_STYLE}
          />
          {entry.label}
        </li>
      ))}
    </ul>
  );
}
