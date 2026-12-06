import { describe, expect, it } from "vitest";

import type { Renderer, Scene, SceneChange, SceneStatus } from "./index.js";

type RequiredSceneSnapshot = {
  id: string;
  actor: string;
  scene: string;
  targets: readonly string[];
  startedAt: number;
  minDuration: number;
  status: SceneStatus;
  sourceEvents: readonly string[];
};

describe("@agent-viewer/renderer-port", () => {
  it("records every scene field when a fake renderer renders a snapshot", () => {
    const rendered: SceneChange[] = [];
    const renderer: Renderer = {
      render(change) {
        rendered.push(change);
      },
    };

    const scene: Scene = {
      id: "scene-1",
      actor: "main",
      scene: "reading_file",
      targets: ["src/app.ts", "src/util.ts"],
      startedAt: 1_200,
      minDuration: 600,
      status: "active",
      sourceEvents: ["evt-1", "evt-2"],
    };
    const change: SceneChange = scene;

    renderer.render(change);

    expect(rendered).toEqual([change]);
    const recorded = rendered[0];
    if (recorded === undefined) {
      throw new Error("render did not record a scene change");
    }

    const snapshot: RequiredSceneSnapshot = recorded;
    expect(snapshot).toEqual({
      id: "scene-1",
      actor: "main",
      scene: "reading_file",
      targets: ["src/app.ts", "src/util.ts"],
      startedAt: 1_200,
      minDuration: 600,
      status: "active",
      sourceEvents: ["evt-1", "evt-2"],
    });
  });
});
