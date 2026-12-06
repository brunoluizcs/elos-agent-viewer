// @vitest-environment jsdom

import type { Renderer, Scene } from "@agent-viewer/renderer-port";
import { describe, expect, it } from "vitest";

import { createSwimlaneRenderer } from "./create-swimlane-renderer";

function scene(overrides: Partial<Scene> = {}): Scene {
  return {
    id: "scene-1",
    actor: "main",
    scene: "thinking",
    targets: [],
    startedAt: 0,
    minDuration: 600,
    status: "active",
    sourceEvents: ["evt-1"],
    ...overrides,
  };
}

describe("createSwimlaneRenderer", () => {
  it("upserts a later snapshot with the same id", () => {
    const renderer = createSwimlaneRenderer();
    const port: Renderer = renderer;

    port.render(scene({ status: "active", targets: ["first.ts"] }));
    port.render(
      scene({
        status: "done",
        targets: ["second.ts"],
        sourceEvents: ["evt-1", "evt-2"],
      }),
    );

    expect(renderer.getSnapshots()).toEqual([
      scene({
        status: "done",
        targets: ["second.ts"],
        sourceEvents: ["evt-1", "evt-2"],
      }),
    ]);
  });

  it("keeps a stable snapshot until the next render", () => {
    const renderer = createSwimlaneRenderer();
    renderer.render(scene());

    expect(renderer.getSnapshots()).toBe(renderer.getSnapshots());
  });

  it("notifies subscribers after a scene is stored", () => {
    const renderer = createSwimlaneRenderer();
    const seen: number[] = [];
    const unsubscribe = renderer.subscribe(() => {
      seen.push(renderer.getSnapshots().length);
    });

    renderer.render(scene({ id: "one" }));
    renderer.render(scene({ id: "two" }));
    unsubscribe();
    renderer.render(scene({ id: "three" }));

    expect(seen).toEqual([1, 2]);
  });
});
