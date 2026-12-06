// @vitest-environment jsdom

import type { Scene } from "@agent-viewer/renderer-port";
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { createSwimlaneRenderer } from "./create-swimlane-renderer";
import { PX_PER_MS } from "./layout";
import { SwimlaneTimeline } from "./SwimlaneTimeline";

function scene(overrides: Partial<Scene> = {}): Scene {
  return {
    id: "scene-1",
    actor: "main",
    scene: "thinking",
    targets: [],
    startedAt: 0,
    minDuration: 600,
    status: "done",
    sourceEvents: [],
    ...overrides,
  };
}

function renderTimeline() {
  const renderer = createSwimlaneRenderer();
  render(<SwimlaneTimeline renderer={renderer} />);
  return renderer;
}

describe("SwimlaneTimeline", () => {
  it("renders one lane per actor with main first", () => {
    const renderer = renderTimeline();

    act(() => {
      renderer.render(
        scene({
          id: "worker-1",
          actor: "worker-a",
          scene: "thinking",
          targets: ["worker"],
        }),
      );
      renderer.render(
        scene({
          id: "main-1",
          actor: "main",
          scene: "reading_file",
          targets: ["main.ts"],
        }),
      );
    });

    const lanes = screen.getAllByRole("region");
    expect(lanes.map((lane) => lane.getAttribute("data-actor"))).toEqual([
      "main",
      "worker-a",
    ]);

    const mainLane = screen.getByRole("region", { name: "main" });
    const workerLane = screen.getByRole("region", { name: "worker-a" });
    expect(mainLane.querySelector("[data-scene-id='main-1']")).toBeTruthy();
    expect(workerLane.querySelector("[data-scene-id='worker-1']")).toBeTruthy();
    expect(mainLane.querySelector("[data-scene-id='worker-1']")).toBeNull();
  });

  it("updates a block in place when the same id is rendered again", () => {
    const renderer = renderTimeline();

    act(() => {
      renderer.render(
        scene({
          id: "same",
          status: "active",
          scene: "thinking",
          targets: ["draft"],
        }),
      );
    });
    act(() => {
      renderer.render(
        scene({
          id: "same",
          status: "done",
          scene: "thinking",
          targets: ["final"],
        }),
      );
    });

    const blocks = document.querySelectorAll("[data-scene-id='same']");
    expect(blocks.length).toBe(1);
    expect(screen.getByText("final")).toBeTruthy();
    expect(screen.queryByText("draft")).toBeNull();
    expect(blocks[0]?.classList.contains("scene-pulse")).toBe(false);
  });

  it("applies the reading class instead of neutral", () => {
    const renderer = renderTimeline();

    act(() => {
      renderer.render(
        scene({ id: "read", scene: "reading_file", targets: ["note.txt"] }),
      );
    });

    const block = document.querySelector("[data-scene-id='read']");
    expect(block?.classList.contains("scene-reading")).toBe(true);
    expect(block?.classList.contains("scene-neutral")).toBe(false);
  });

  it("uses the neutral class for an unknown scene", () => {
    const renderer = renderTimeline();

    expect(() => {
      act(() => {
        renderer.render(scene({ id: "unknown", scene: "no_such_kind" }));
      });
    }).not.toThrow();

    const block = document.querySelector("[data-scene-id='unknown']");
    expect(block?.classList.contains("scene-neutral")).toBe(true);
  });

  it("applies the failure class to a failed command", () => {
    const renderer = renderTimeline();

    act(() => {
      renderer.render(
        scene({
          id: "cmd",
          scene: "running_command",
          status: "failed",
          targets: ["pnpm test"],
        }),
      );
    });

    const block = document.querySelector("[data-scene-id='cmd']");
    expect(block?.classList.contains("scene-command-failure")).toBe(true);
  });

  it("pulses only the active block", () => {
    const renderer = renderTimeline();

    act(() => {
      renderer.render(
        scene({ id: "live", status: "active", scene: "thinking" }),
      );
      renderer.render(
        scene({
          id: "settled",
          status: "done",
          scene: "editing_file",
          targets: ["app.ts"],
          startedAt: 600,
        }),
      );
    });

    const live = document.querySelector("[data-scene-id='live']");
    const settled = document.querySelector("[data-scene-id='settled']");
    expect(live?.classList.contains("scene-pulse")).toBe(true);
    expect(settled?.classList.contains("scene-pulse")).toBe(false);
  });

  it("positions a block from startedAt and minDuration", () => {
    const renderer = renderTimeline();

    act(() => {
      renderer.render(
        scene({
          id: "box",
          startedAt: 600,
          minDuration: 600,
          scene: "tool_call",
          targets: ["grep"],
        }),
      );
    });

    const block = document.querySelector("[data-scene-id='box']");
    expect(block).toBeInstanceOf(HTMLElement);
    if (!(block instanceof HTMLElement)) {
      throw new Error("missing block");
    }
    expect(block.style.left).toBe(`${600 * PX_PER_MS}px`);
    expect(block.style.width).toBe(`${600 * PX_PER_MS}px`);
  });

  it("shows a multi-file label for four reading targets", () => {
    const renderer = renderTimeline();

    act(() => {
      renderer.render(
        scene({
          id: "files",
          scene: "reading_file",
          targets: ["a.ts", "b.ts", "c.ts", "d.ts"],
        }),
      );
    });

    expect(screen.getByText("4 files")).toBeTruthy();
  });
});
