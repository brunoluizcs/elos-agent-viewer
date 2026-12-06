// @vitest-environment jsdom

import type { SceneChange } from "@agent-viewer/renderer-port";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { App, createShellRenderer } from "./App";

describe("App", () => {
  it("renders the viewer shell", () => {
    render(<App />);

    expect(screen.getByRole("heading", { name: "Agent Viewer" })).toBeTruthy();
    expect(screen.getByText("Renderer shell ready.")).toBeTruthy();
  });

  it("implements the renderer port", () => {
    const change: SceneChange = {
      id: "shell-1",
      actor: "main",
      scene: "thinking",
      targets: [],
      startedAt: 0,
      minDuration: 600,
      status: "active",
      sourceEvents: [],
    };

    expect(createShellRenderer().render(change)).toBeUndefined();
  });
});
