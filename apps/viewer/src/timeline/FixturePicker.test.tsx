// @vitest-environment jsdom

import type { Scene } from "@agent-viewer/renderer-port";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import editTestScenes from "../../public/fixtures/scenes/edit-test.no-partial.scenes.json";
import failedScenes from "../../public/fixtures/scenes/failed.no-partial.scenes.json";
import readScenes from "../../public/fixtures/scenes/read.no-partial.scenes.json";
import subagentScenes from "../../public/fixtures/scenes/subagent.no-partial.scenes.json";
import { createSwimlaneRenderer } from "./create-swimlane-renderer";
import { SCENE_FIXTURE_IDS, FixturePicker } from "./FixturePicker";

const COMMITTED_FIXTURES: Readonly<Record<string, unknown>> = {
  "read.no-partial": readScenes,
  "subagent.no-partial": subagentScenes,
  "failed.no-partial": failedScenes,
  "edit-test.no-partial": editTestScenes,
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("FixturePicker", () => {
  it("lists the four scene fixtures", () => {
    render(<FixturePicker selectedId={null} onScenes={() => {}} />);

    const labels = screen
      .getAllByRole("option")
      .map((option) => option.textContent);
    expect(labels).toEqual(["Choose a fixture", ...SCENE_FIXTURE_IDS]);
  });

  it.each(Object.entries(COMMITTED_FIXTURES))(
    "feeds %s scenes into the renderer",
    async (fixtureId, body) => {
      const renderer = createSwimlaneRenderer();
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => ({
          ok: true,
          json: async () => body,
        })),
      );

      render(
        <FixturePicker
          selectedId={null}
          onScenes={(_id, scenes) => {
            for (const scene of scenes) {
              renderer.render(scene);
            }
          }}
        />,
      );

      fireEvent.change(screen.getByLabelText("Scene fixture"), {
        target: { value: fixtureId },
      });

      await waitFor(() => {
        expect(renderer.getSnapshots()).toHaveLength(sceneCount(body));
      });

      expect(fetch).toHaveBeenCalledWith(
        `/fixtures/scenes/${fixtureId}.scenes.json`,
      );
      expect(renderer.getSnapshots().map((scene) => scene.id)).toEqual(
        sceneIds(body),
      );
      expect(renderer.getSnapshots().map((scene) => scene.status)).toEqual(
        sceneStatuses(body),
      );
    },
  );

  it("ignores a slower response after a newer fixture is chosen", async () => {
    const first = deferred<{ ok: boolean; json: () => Promise<unknown> }>();
    const received: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/read.no-partial.scenes.json")) {
          return first.promise;
        }
        return Promise.resolve({
          ok: true,
          json: async () => [scene({ id: "newer" })],
        });
      }),
    );

    render(
      <FixturePicker
        selectedId={null}
        onScenes={(fixtureId) => {
          received.push(fixtureId);
        }}
      />,
    );

    const picker = screen.getByLabelText("Scene fixture");
    fireEvent.change(picker, { target: { value: "read.no-partial" } });
    fireEvent.change(picker, { target: { value: "failed.no-partial" } });

    await waitFor(() => {
      expect(received).toEqual(["failed.no-partial"]);
    });

    first.resolve({
      ok: true,
      json: async () => [scene({ id: "older" })],
    });
    await Promise.resolve();
    await Promise.resolve();

    expect(received).toEqual(["failed.no-partial"]);
  });

  it("reports an invalid fixture and does not publish scenes", async () => {
    const onScenes = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ nope: true }),
      })),
    );

    render(<FixturePicker selectedId={null} onScenes={onScenes} />);
    fireEvent.change(screen.getByLabelText("Scene fixture"), {
      target: { value: "read.no-partial" },
    });

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Could not load read.no-partial");
    expect(onScenes).not.toHaveBeenCalled();
  });

  it("reports a failed response and does not publish scenes", async () => {
    const onScenes = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        json: async () => [],
      })),
    );

    render(<FixturePicker selectedId={null} onScenes={onScenes} />);
    fireEvent.change(screen.getByLabelText("Scene fixture"), {
      target: { value: "failed.no-partial" },
    });

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Could not load failed.no-partial");
    expect(onScenes).not.toHaveBeenCalled();
  });
});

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

function sceneCount(body: unknown): number {
  return Array.isArray(body) ? body.length : 0;
}

function sceneIds(body: unknown): string[] {
  if (!Array.isArray(body)) {
    return [];
  }
  return body.map((item) => {
    if (typeof item === "object" && item !== null && "id" in item) {
      return String(item.id);
    }
    return "";
  });
}

function sceneStatuses(body: unknown): string[] {
  if (!Array.isArray(body)) {
    return [];
  }
  return body.map((item) => {
    if (typeof item === "object" && item !== null && "status" in item) {
      return String(item.status);
    }
    return "";
  });
}

function deferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
} {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
