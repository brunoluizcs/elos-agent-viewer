// @vitest-environment jsdom

import type { Scene } from "@agent-viewer/renderer-port";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import failedScenes from "../public/fixtures/scenes/failed.no-partial.scenes.json";
import subagentScenes from "../public/fixtures/scenes/subagent.no-partial.scenes.json";

import { App } from "./App";
import type { ScrollMetrics } from "./timeline/use-follow-scroll";
import { useFollowScroll } from "./timeline/use-follow-scroll";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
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
  it("shows the legend swatches for mapped kinds", () => {
    render(<App />);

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

    render(<App />);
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

    render(<App />);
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

    render(<App />);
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
        const body = url.includes("subagent.no-partial")
          ? subagentScenes
          : [];
        return { ok: true, json: async () => body };
      }),
    );

    render(<App />);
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

    render(<App />);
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
