// @vitest-environment jsdom

import type { Scene } from "@agent-viewer/renderer-port";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { SceneDetail } from "./SceneDetail";

afterEach(() => {
  cleanup();
});

function scene(overrides: Partial<Scene> = {}): Scene {
  return {
    id: "scene-9",
    actor: "main",
    scene: "reading_file",
    targets: ["note.txt"],
    startedAt: 1200,
    minDuration: 600,
    status: "failed",
    sourceEvents: ["evt-9"],
    ...overrides,
  };
}

function detailText(): string {
  return (
    screen.getByRole("complementary", { name: "Scene detail" }).textContent ??
    ""
  );
}

describe("SceneDetail", () => {
  it("asks for a block when nothing is selected", () => {
    render(<SceneDetail scene={null} />);

    expect(detailText()).toContain("Select a block to see its details.");
    expect(detailText()).not.toContain("Duration");
  });

  it("lists targets, status, duration, and source events for the scene", () => {
    render(
      <SceneDetail
        scene={scene({
          targets: ["a.ts", "b.ts"],
          sourceEvents: ["evt-1", "evt-2"],
        })}
      />,
    );

    const text = detailText();
    expect(text).toContain("scene-9");
    expect(text).toContain("a.ts");
    expect(text).toContain("b.ts");
    expect(text).toContain("failed");
    expect(text).toContain("600 ms");
    expect(text).toContain("evt-1");
    expect(text).toContain("evt-2");
  });

  it("shows an empty marker when targets and source events are missing", () => {
    render(<SceneDetail scene={scene({ targets: [], sourceEvents: [] })} />);

    const text = detailText();
    expect(text).toContain("Targets");
    expect(text).toContain("Source events");
    expect(text).toContain("None");
  });
});
