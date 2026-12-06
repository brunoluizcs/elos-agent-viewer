import { describe, expect, it } from "vitest";

import type { Renderer, SceneChange } from "./index.js";

describe("@agent-viewer/renderer-port", () => {
  it("invokes render on a fake renderer implementation", () => {
    const rendered: SceneChange[] = [];
    const renderer: Renderer = {
      render(change) {
        rendered.push(change);
      },
    };

    const change: SceneChange = { sceneId: "office" };
    renderer.render(change);

    expect(rendered).toEqual([change]);
  });
});
