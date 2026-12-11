// @vitest-environment jsdom

import type { Scene } from "@agent-viewer/renderer-port";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import failedScenes from "../public/fixtures/scenes/failed.no-partial.scenes.json";
import subagentScenes from "../public/fixtures/scenes/subagent.no-partial.scenes.json";

import { App } from "./App";
import type { ScrollMetrics } from "./timeline/use-follow-scroll";
import { useFollowScroll } from "./timeline/use-follow-scroll";

const { pixelRender, placeActor, phaserBoots } = vi.hoisted(() => ({
  pixelRender: vi.fn(),
  placeActor: vi.fn(),
  phaserBoots: [] as { readonly characterBaseUrl: string }[],
}));

vi.mock("./pixel/create-pixel-renderer", () => ({
  createPixelRenderer: () => ({
    render: pixelRender,
    rememberPlacement: () => {},
  }),
}));

vi.mock("./pixel/phaser-world", () => ({
  createPhaserWorld: (options: { readonly characterBaseUrl: string }) => {
    phaserBoots.push({ characterBaseUrl: options.characterBaseUrl });
    return {
      placeActor,
      moveActor: () => {},
      setIcon: () => {},
      setLabel: () => {},
      setBubble: () => {},
      setEffect: () => {},
      setAnimation: () => {},
      destroy: () => {},
      pointNames: ["read", "edit", "command", "think", "web", "spawn", "exit"],
      walkSpeed: 4,
      animationNames: ["idle", "walk"],
      mapIconOverrides: {},
      defaultIconIds: {
        read: "read",
        edit: "edit",
        command: "command",
        think: "think",
        web: "web",
      },
      overflowOffset: { x: 1, y: 0 },
      collision: {
        width: 2,
        height: 2,
        blocked: [
          [false, false],
          [false, false],
        ],
      },
      tileOf: () => ({ x: 1, y: 1 }),
      actorTile: () => null,
    };
  },
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  pixelRender.mockClear();
  placeActor.mockClear();
  phaserBoots.length = 0;
  window.history.replaceState(null, "", "/");
});

const LEGEND = [
  ["Thinking", "scene-thinking"],
  ["Reading file", "scene-reading"],
  ["Editing file", "scene-editing"],
  ["Running command", "scene-command"],
  ["Tool call", "scene-tool"],
  ["Neutral", "scene-neutral"],
  ["Command succeeded", "scene-command-success"],
  ["Command failed", "scene-command-failure"],
] as const;

describe("App", () => {
  it("opens on the pixel view without the swimlane chrome", () => {
    render(<App timeMs={0} />);

    expect(selectValue("View")).toBe("pixel");
    expect(screen.getByLabelText("Scene fixture")).toBeTruthy();
    expect(document.querySelector(".swimlane")).toBeNull();
    expect(screen.queryByRole("list", { name: "Scene legend" })).toBeNull();
    expect(
      screen.queryByRole("complementary", { name: "Scene detail" }),
    ).toBeNull();
  });

  it("treats an invalid view query as the pixel view", () => {
    window.history.replaceState(null, "", "/?view=nope");
    render(<App timeMs={0} />);

    expect(selectValue("View")).toBe("pixel");
    expect(document.querySelector(".swimlane")).toBeNull();
  });

  it("plays fixture time from the caller and keeps it when the view changes", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const body = playbackBody(String(input));
        if (body === null) {
          return { ok: false, json: async () => ({}) };
        }
        return { ok: true, json: async () => body };
      }),
    );

    const view = render(<App timeMs={0} />);
    expect(await screen.findByTestId("pixel-stage")).toBeTruthy();
    await waitFor(() => {
      expect(phaserBoots.map((boot) => boot.characterBaseUrl)).toContain(
        "/themes/ninja",
      );
    });
    pixelRender.mockClear();

    fireEvent.change(screen.getByLabelText("Scene fixture"), {
      target: { value: "read.no-partial" },
    });
    await waitFor(() => {
      expect(renderedSnapshots()).toEqual([
        { id: "scene-a", status: "active" },
      ]);
    });

    pixelRender.mockClear();
    view.rerender(<App timeMs={600} />);
    await waitFor(() => {
      expect(renderedSnapshots()).toEqual([
        { id: "scene-a", status: "done" },
        { id: "scene-b", status: "active" },
      ]);
    });

    fireEvent.change(screen.getByLabelText("View"), {
      target: { value: "swimlane" },
    });
    expect(selectValue("Scene fixture")).toBe("read.no-partial");
    expect(document.querySelector("main")?.getAttribute("data-clock-ms")).toBe(
      "600",
    );
    expect(document.querySelector(".swimlane")).toBeTruthy();
    expect(window.location.search).toContain("view=swimlane");
    expect(window.location.search).toContain("map=escritorio");
    expect(window.location.search).toContain("char=ninja");

    pixelRender.mockClear();
    placeActor.mockClear();
    fireEvent.change(screen.getByLabelText("View"), {
      target: { value: "pixel" },
    });
    await waitFor(() => {
      expect(placeActor).toHaveBeenCalled();
    });
    expect(pixelRender).not.toHaveBeenCalled();
    expect(selectValue("Scene fixture")).toBe("read.no-partial");
    expect(document.querySelector("main")?.getAttribute("data-clock-ms")).toBe(
      "600",
    );
  });

  it("shows the legend swatches for mapped kinds", () => {
    renderSwimlane();

    expect(screen.getByRole("heading", { name: "Agent Viewer" })).toBeTruthy();
    expect(screen.getByLabelText("Scene fixture")).toBeTruthy();

    const legend = screen.getByRole("list", { name: "Scene legend" });
    for (const [label, className] of LEGEND) {
      const item = within(legend).getByText(label).closest("li");
      expect(item?.querySelector(`.${className}`)).toBeTruthy();
    }
  });

  it("replaces swimlane scenes when another fixture is chosen", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        const body = url.includes("failed.no-partial")
          ? [
              scene({
                id: "second",
                actor: "worker-a",
                targets: ["two.ts"],
                scene: "editing_file",
              }),
            ]
          : [
              scene({
                id: "first",
                targets: ["one.ts"],
                scene: "reading_file",
              }),
            ];
        return Promise.resolve({
          ok: true,
          json: async () => body,
        });
      }),
    );

    renderSwimlane();
    const picker = screen.getByLabelText("Scene fixture");

    fireEvent.change(picker, { target: { value: "read.no-partial" } });
    expect(await screen.findByText("one.ts")).toBeTruthy();
    expect(screen.queryByText("two.ts")).toBeNull();

    fireEvent.change(picker, { target: { value: "failed.no-partial" } });
    expect(await screen.findByText("two.ts")).toBeTruthy();
    expect(screen.queryByText("one.ts")).toBeNull();
    expect(screen.getByRole("region", { name: "worker-a" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "main" })).toBeNull();
  });

  it("shows the clicked block in the detail panel", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => [
          scene({
            id: "scene-9",
            targets: ["note.txt"],
            status: "failed",
            minDuration: 600,
            sourceEvents: ["evt-9"],
            scene: "running_command",
          }),
        ],
      })),
    );

    renderSwimlane();
    fireEvent.change(screen.getByLabelText("Scene fixture"), {
      target: { value: "failed.no-partial" },
    });

    const block = await screen.findByText("note.txt");
    fireEvent.click(block);

    const detail = screen.getByRole("complementary", { name: "Scene detail" });
    const text = detail.textContent ?? "";
    expect(text).toContain("scene-9");
    expect(text).toContain("note.txt");
    expect(text).toContain("failed");
    expect(text).toContain("600 ms");
    expect(text).toContain("evt-9");
  });

  it("follows the end until a manual scroll, then follows again for the next fixture", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        const label = url.includes("subagent.no-partial")
          ? "next.ts"
          : "wide.ts";
        return Promise.resolve({
          ok: true,
          json: async () => [scene({ id: label, targets: [label] })],
        });
      }),
    );

    renderSwimlane();
    const scroller = document.querySelector(".swimlane");
    if (!(scroller instanceof HTMLElement)) {
      throw new Error("missing timeline scroller");
    }
    Object.defineProperty(scroller, "scrollWidth", {
      configurable: true,
      value: 1000,
    });
    Object.defineProperty(scroller, "clientWidth", {
      configurable: true,
      value: 200,
    });

    fireEvent.change(screen.getByLabelText("Scene fixture"), {
      target: { value: "read.no-partial" },
    });

    expect(await screen.findByText("wide.ts")).toBeTruthy();
    expect(scroller.scrollLeft).toBe(800);
    expect(followingFlag()).toBe("true");

    scroller.scrollLeft = 15;
    fireEvent.scroll(scroller);
    expect(followingFlag()).toBe("false");
    expect(scroller.scrollLeft).toBe(15);

    fireEvent.change(screen.getByLabelText("Scene fixture"), {
      target: { value: "subagent.no-partial" },
    });

    expect(await screen.findByText("next.ts")).toBeTruthy();
    expect(screen.queryByText("wide.ts")).toBeNull();
    expect(scroller.scrollLeft).toBe(800);
    expect(followingFlag()).toBe("true");
  });

  it("shows a subagent lane when the subagent committed fixture loads", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const body = url.includes("subagent.no-partial") ? subagentScenes : [];
        return { ok: true, json: async () => body };
      }),
    );

    renderSwimlane();
    fireEvent.change(screen.getByLabelText("Scene fixture"), {
      target: { value: "subagent.no-partial" },
    });

    expect(await screen.findByRole("region", { name: "main" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "subagent" })).toBeTruthy();
  });

  it("applies failure styling when the failed committed fixture loads", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const body = url.includes("failed.no-partial") ? failedScenes : [];
        return { ok: true, json: async () => body };
      }),
    );

    renderSwimlane();
    fireEvent.change(screen.getByLabelText("Scene fixture"), {
      target: { value: "failed.no-partial" },
    });

    await screen.findByRole("region", { name: "main" });
    const failedBlock = document.querySelector(
      "[data-scene-id='scene-3'].scene-command-failure",
    );
    expect(failedBlock).toBeTruthy();
  });
});

function renderSwimlane() {
  window.history.replaceState(null, "", "/?view=swimlane");
  return render(<App timeMs={0} />);
}

function selectValue(label: string): string {
  const element = screen.getByLabelText(label);
  if (!(element instanceof HTMLSelectElement)) {
    throw new Error(`${label} is not a select`);
  }
  return element.value;
}

const THEME_DIRECTIONS = { up: 1, down: 0, left: 2, right: 3 };

function playbackBody(url: string): unknown {
  if (url.includes("read.no-partial")) {
    return [
      scene({
        id: "scene-a",
        scene: "reading_file",
        targets: ["one.ts"],
        startedAt: 0,
        minDuration: 600,
        status: "done",
      }),
      scene({
        id: "scene-b",
        scene: "editing_file",
        targets: ["two.ts"],
        startedAt: 600,
        minDuration: 600,
        status: "done",
      }),
    ];
  }
  if (url.includes("office.tmj")) {
    return { width: 8, height: 8, tilewidth: 16, tileheight: 16 };
  }
  if (url.includes("/themes/escritorio/theme.json")) {
    return {
      id: "escritorio",
      type: "map",
      tileSize: 16,
      scale: 3,
      walkSpeed: 4,
      overflowOffset: { x: 1, y: 0 },
      collisionLayer: "collision",
      objectLayer: "stations",
      tiledFile: "office.tmj",
    };
  }
  if (url.includes("/themes/ninja/theme.json")) {
    return {
      id: "ninja",
      type: "character",
      frameWidth: 32,
      frameHeight: 32,
      animations: { idle: THEME_DIRECTIONS, walk: THEME_DIRECTIONS },
      variants: ["blue"],
    };
  }
  if (url.includes("/themes/index.json") && !url.includes("/themes/local/")) {
    return { maps: ["escritorio"], characters: ["ninja"] };
  }
  return null;
}

function renderedSnapshots(): { id: string; status: string }[] {
  const found: { id: string; status: string }[] = [];
  for (const call of pixelRender.mock.calls) {
    const value: unknown = call[0];
    if (isSnapshot(value)) {
      found.push({ id: value.id, status: value.status });
    }
  }
  return found;
}

function isSnapshot(
  value: unknown,
): value is { readonly id: string; readonly status: string } {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  if (!("id" in value) || !("status" in value)) {
    return false;
  }
  return typeof value.id === "string" && typeof value.status === "string";
}

function followingFlag(): string | null {
  return (
    document
      .querySelector("[data-following]")
      ?.getAttribute("data-following") ?? null
  );
}

describe("useFollowScroll", () => {
  it("tracks the end until the manual scroll handler runs, then resumes on fixture change", () => {
    const target: ScrollMetrics = {
      scrollWidth: 500,
      clientWidth: 100,
      scrollLeft: 0,
    };
    const harness = render(
      <FollowHarness
        fixtureKey="read.no-partial"
        extentPx={500}
        target={target}
      />,
    );

    expect(screen.getByTestId("following").textContent).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "sync" }));
    expect(target.scrollLeft).toBe(400);

    target.scrollWidth = 900;
    fireEvent.click(screen.getByRole("button", { name: "sync" }));
    expect(target.scrollLeft).toBe(800);

    fireEvent.click(screen.getByRole("button", { name: "manual scroll" }));
    expect(screen.getByTestId("following").textContent).toBe("false");

    target.scrollLeft = 20;
    target.scrollWidth = 1200;
    fireEvent.click(screen.getByRole("button", { name: "sync" }));
    expect(target.scrollLeft).toBe(20);
    expect(screen.getByTestId("following").textContent).toBe("false");

    harness.rerender(
      <FollowHarness
        fixtureKey="failed.no-partial"
        extentPx={1200}
        target={target}
      />,
    );
    expect(screen.getByTestId("following").textContent).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "sync" }));
    expect(target.scrollLeft).toBe(1100);
  });
});

function FollowHarness({
  fixtureKey,
  extentPx,
  target,
}: {
  readonly fixtureKey: string | null;
  readonly extentPx: number;
  readonly target: ScrollMetrics;
}) {
  const follow = useFollowScroll(fixtureKey, extentPx);
  return (
    <div>
      <span data-testid="following">{String(follow.following)}</span>
      <button type="button" onClick={follow.onManualScroll}>
        manual scroll
      </button>
      <button
        type="button"
        onClick={() => {
          follow.syncToEnd(target);
        }}
      >
        sync
      </button>
    </div>
  );
}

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
