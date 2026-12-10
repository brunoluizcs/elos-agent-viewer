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

import { PixelStage } from "./PixelStage";
import type { CharacterTheme, MapTheme } from "./parse-theme";
import type {
  CollisionGrid,
  NamedPoint,
  Pathfinder,
  PixelEffect,
  PixelWorld,
  TilePoint,
} from "./pixel-world";
import * as presentSceneModule from "./present-scene";

const { phaserBoots } = vi.hoisted(() => ({
  phaserBoots: [] as { readonly characterBaseUrl: string }[],
}));

vi.mock("./phaser-world", () => ({
  createPhaserWorld: (options: { readonly characterBaseUrl: string }) => {
    phaserBoots.push({ characterBaseUrl: options.characterBaseUrl });
    return {
      placeActor() {},
      moveActor() {},
      setIcon() {},
      setLabel() {},
      setBubble() {},
      setEffect() {},
      setAnimation() {},
      destroy() {},
      pointNames: ["read", "think", "spawn", "exit"],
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
      tileOf: () => null,
      actorTile: () => null,
    };
  },
}));

const realPresentScene = presentSceneModule.presentScene;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  phaserBoots.length = 0;
});

const directions = { up: 1, down: 0, left: 2, right: 3 };

const mapTheme: MapTheme = {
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

const characterTheme: CharacterTheme = {
  id: "ninja",
  type: "character",
  frameWidth: 32,
  frameHeight: 32,
  animations: { idle: directions, walk: directions },
  variants: ["blue"],
};

const pathfinder: Pathfinder = {
  findPath(_grid, from, to) {
    if (from.x === to.x && from.y === to.y) {
      return [];
    }
    return [
      { x: from.x, y: from.y },
      { x: to.x, y: to.y },
    ];
  },
};

describe("PixelStage", () => {
  it("places the last of two stations and the single station without moving", async () => {
    const spy = vi
      .spyOn(presentSceneModule, "presentScene")
      .mockImplementation((scene, ctx) => {
        expect(scene).not.toHaveProperty("placement");
        return realPresentScene(scene, ctx);
      });
    const recording = recordingWorld(stationPoints());
    const scenes = [
      scene({
        id: "main-read",
        actor: "main",
        scene: "reading_file",
        targets: ["notes.txt"],
        status: "active",
      }),
      scene({
        id: "worker-think",
        actor: "worker-a",
        scene: "thinking",
        targets: [],
        status: "active",
      }),
    ];

    render(
      <PixelStage
        entry="hydrate"
        timeMs={0}
        scenes={scenes}
        map={mapTheme}
        character={characterTheme}
        world={recording.world}
        pathfinder={pathfinder}
      />,
    );

    await waitFor(() => {
      expect(recording.places).toHaveLength(2);
    });
    expect(recording.moves).toEqual([]);
    expect(recording.places).toContainEqual({
      actorId: "main",
      tile: tile("read"),
    });
    expect(recording.places).toContainEqual({
      actorId: "worker-a",
      tile: tile("think"),
    });
    expect(scenes[0]).not.toHaveProperty("placement");
    expect(spy).toHaveBeenCalled();
    expect(
      screen.getByRole("dialog", { name: "Dialogue" }).textContent,
    ).toContain("notes.txt");
  });

  it("REQ-13: hover and click show the subagent label", async () => {
    const recording = recordingWorld(stationPoints());
    const scenes = [
      scene({
        actor: "main",
        scene: "reading_file",
        targets: ["notes.txt"],
        status: "active",
      }),
      scene({
        id: "worker-1",
        actor: "worker-a",
        scene: "thinking",
        targets: [],
        status: "active",
      }),
    ];
    const props = {
      entry: "hydrate" as const,
      timeMs: 0,
      scenes,
      map: mapTheme,
      character: characterTheme,
      world: recording.world,
      pathfinder,
    };

    const hovered = render(<PixelStage {...props} />);
    const before = screen.getByRole("button", { name: "worker-a" });
    expect(
      screen.getByRole("dialog", { name: "Dialogue" }).textContent,
    ).toContain("notes.txt");
    expect(before.parentElement?.querySelector("[hidden]")?.textContent).toBe(
      "thinking",
    );
    fireEvent.mouseEnter(before);
    expect(before.parentElement?.querySelector("[hidden]")).toBeNull();
    expect(before.parentElement?.textContent).toContain("thinking");
    hovered.unmount();

    const clicked = render(<PixelStage {...props} />);
    const button = screen.getByRole("button", { name: "worker-a" });
    expect(button.parentElement?.querySelector("[hidden]")).toBeTruthy();
    fireEvent.click(button);
    expect(button.parentElement?.querySelector("[hidden]")).toBeNull();
    clicked.unmount();
  });

  it("plays a stored done scene as active until the terminal instant", async () => {
    const recording = recordingWorld(stationPoints());
    const scenes = [
      scene({
        id: "scene-a",
        scene: "reading_file",
        targets: ["one.ts"],
        startedAt: 0,
        minDuration: 600,
        status: "done",
      }),
    ];
    const view = render(
      <PixelStage
        entry="play"
        timeMs={0}
        scenes={scenes}
        map={mapTheme}
        character={characterTheme}
        world={recording.world}
        pathfinder={pathfinder}
      />,
    );

    await waitFor(() => {
      expect(recording.places.length).toBeGreaterThan(0);
    });
    const placesAtStart = recording.places.length;
    const effectsAtStart = recording.effects.length;

    view.rerender(
      <PixelStage
        entry="play"
        timeMs={200}
        scenes={scenes}
        map={mapTheme}
        character={characterTheme}
        world={recording.world}
        pathfinder={pathfinder}
      />,
    );
    expect(recording.places).toHaveLength(placesAtStart);
    expect(recording.effects).toHaveLength(effectsAtStart);
    expect(recording.moves).toEqual([]);

    view.rerender(
      <PixelStage
        entry="play"
        timeMs={600}
        scenes={scenes}
        map={mapTheme}
        character={characterTheme}
        world={recording.world}
        pathfinder={pathfinder}
      />,
    );
    await waitFor(() => {
      expect(recording.effects.some((effect) => effect.effect === "hop")).toBe(
        true,
      );
    });
  });

  it("keeps a non-main actor until the terminal snapshot walks to exit", async () => {
    const recording = recordingWorld(stationPoints());
    const scenes = [
      scene({
        id: "worker-1",
        actor: "worker-a",
        scene: "thinking",
        targets: [],
        startedAt: 0,
        minDuration: 600,
        status: "done",
      }),
    ];
    const view = render(
      <PixelStage
        entry="hydrate"
        timeMs={0}
        scenes={scenes}
        map={mapTheme}
        character={characterTheme}
        world={recording.world}
        pathfinder={pathfinder}
      />,
    );

    await waitFor(() => {
      expect(recording.places).toContainEqual({
        actorId: "worker-a",
        tile: tile("think"),
      });
    });
    expect(recording.moves).toEqual([]);
    expect(recording.destroyed).toBe(false);

    view.rerender(
      <PixelStage
        entry="hydrate"
        timeMs={600}
        scenes={scenes}
        map={mapTheme}
        character={characterTheme}
        world={recording.world}
        pathfinder={pathfinder}
      />,
    );

    await waitFor(() => {
      expect(recording.moves.length).toBeGreaterThan(0);
    });
    const lastMove = recording.moves[recording.moves.length - 1];
    const end = lastMove?.path[lastMove.path.length - 1];
    expect(end).toEqual(tile("exit"));
    expect(recording.world.actorTile("worker-a")).toEqual(tile("exit"));
    expect(recording.destroyed).toBe(false);

    view.unmount();
    expect(recording.destroyed).toBe(true);
  });

  it("frames the whole map when it fits and drags only in actors mode", () => {
    const recording = recordingWorld(stationPoints());
    const fitted = render(
      <PixelStage
        timeMs={0}
        scenes={[]}
        map={mapTheme}
        character={characterTheme}
        world={recording.world}
        pathfinder={pathfinder}
        mapPixels={{ width: 100, height: 100 }}
        viewportPixels={{ width: 250, height: 250 }}
      />,
    );
    const fittedStage = screen.getByTestId("pixel-stage");
    expect(fittedStage.getAttribute("data-camera")).toBe("whole-map");
    expect(fittedStage.getAttribute("data-scale")).toBe("2");
    expect(fittedStage.getAttribute("data-drag")).toBe("false");
    expect(screen.getByTestId("pixel-parent").style.imageRendering).toBe(
      "pixelated",
    );
    firePointer("pointerdown", 0, 0);
    firePointer("pointermove", 30, 12);
    expect(screen.getByTestId("pixel-parent").style.transform).toBe("scale(2)");
    fitted.unmount();

    const crowded = recordingWorld(stationPoints());
    render(
      <PixelStage
        timeMs={0}
        scenes={[]}
        map={mapTheme}
        character={characterTheme}
        world={crowded.world}
        pathfinder={pathfinder}
        mapPixels={{ width: 4000, height: 4000 }}
        viewportPixels={{ width: 100, height: 100 }}
      />,
    );
    expect(screen.getByTestId("pixel-stage").getAttribute("data-camera")).toBe(
      "actors",
    );
    expect(screen.getByTestId("pixel-stage").getAttribute("data-drag")).toBe(
      "true",
    );
    firePointer("pointerdown", 10, 10);
    firePointer("pointermove", 40, 25);
    expect(screen.getByTestId("pixel-parent").style.transform).toContain(
      "translate(30px, 15px)",
    );
  });

  it("REQ-37: passes the catalog character folder through on boot", async () => {
    stubTinyMap();
    render(
      <PixelStage
        timeMs={0}
        scenes={[]}
        map={mapTheme}
        character={characterTheme}
        pathfinder={pathfinder}
        characterBaseUrl="/themes/local/hero"
      />,
    );

    await waitFor(() => {
      expect(phaserBoots.map((boot) => boot.characterBaseUrl)).toEqual([
        "/themes/local/hero",
      ]);
    });
  });

  it("REQ-37: strips one trailing slash from the character folder", async () => {
    stubTinyMap();
    render(
      <PixelStage
        timeMs={0}
        scenes={[]}
        map={mapTheme}
        character={characterTheme}
        pathfinder={pathfinder}
        characterBaseUrl="/themes/local/hero/"
      />,
    );

    await waitFor(() => {
      expect(phaserBoots.map((boot) => boot.characterBaseUrl)).toEqual([
        "/themes/local/hero",
      ]);
    });
  });

  it("REQ-37: encodes the character id when the folder prop is omitted", async () => {
    stubTinyMap();
    render(
      <PixelStage
        timeMs={0}
        scenes={[]}
        map={mapTheme}
        character={{ ...characterTheme, id: "my hero" }}
        pathfinder={pathfinder}
      />,
    );

    await waitFor(() => {
      expect(phaserBoots.map((boot) => boot.characterBaseUrl)).toEqual([
        "/themes/my%20hero",
      ]);
    });
  });

  it("REQ-38: setAnimation runs with walk before placeActor when presentation says walk", async () => {
    const spy = vi
      .spyOn(presentSceneModule, "presentScene")
      .mockImplementation((input, context) => ({
        ...realPresentScene(input, context),
        animation: "walk",
      }));
    const recording = recordingWorld(stationPoints());
    const scenes = [
      scene({
        actor: "main",
        scene: "reading_file",
        targets: ["notes.txt"],
        status: "active",
      }),
    ];

    render(
      <PixelStage
        entry="hydrate"
        timeMs={0}
        scenes={scenes}
        map={mapTheme}
        character={characterTheme}
        world={recording.world}
        pathfinder={pathfinder}
      />,
    );

    await waitFor(() => {
      expect(recording.places).toHaveLength(1);
    });
    expect(recording.animations).toEqual([
      { actorId: "main", animation: "walk" },
    ]);
    expect(recording.sequence.indexOf("setAnimation:main")).toBeLessThan(
      recording.sequence.indexOf("placeActor:main"),
    );
    expect(recording.moves).toEqual([]);
    spy.mockRestore();
  });

  it("REQ-38: reading_file hydration records idle when only idle and walk are named", async () => {
    const recording = recordingWorld(stationPoints());
    render(
      <PixelStage
        entry="hydrate"
        timeMs={0}
        scenes={[
          scene({
            actor: "main",
            scene: "reading_file",
            targets: ["notes.txt"],
            status: "active",
          }),
        ]}
        map={mapTheme}
        character={characterTheme}
        world={recording.world}
        pathfinder={pathfinder}
      />,
    );

    await waitFor(() => {
      expect(recording.places).toHaveLength(1);
    });
    expect(recording.animations).toEqual([
      { actorId: "main", animation: "idle" },
    ]);
    expect(recording.moves).toEqual([]);
  });
});

function stubTinyMap(): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      json: async () => ({
        width: 2,
        height: 2,
        tilewidth: 16,
        tileheight: 16,
      }),
    })),
  );
}

function firePointer(
  type: "pointerdown" | "pointermove",
  clientX: number,
  clientY: number,
): void {
  const node = screen.getByTestId("pixel-camera");
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX,
    clientY,
  });
  Object.defineProperty(event, "pointerId", { value: 1 });
  fireEvent(node, event);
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

function tile(name: string): TilePoint {
  const found = stationPoints().find((point) => point.name === name);
  if (found === undefined) {
    throw new Error(`Missing station ${name}`);
  }
  return { x: found.tile.x, y: found.tile.y };
}

function stationPoints(): NamedPoint[] {
  return [
    { name: "read", tile: { x: 1, y: 1 } },
    { name: "edit", tile: { x: 2, y: 1 } },
    { name: "command", tile: { x: 3, y: 1 } },
    { name: "think", tile: { x: 4, y: 1 } },
    { name: "web", tile: { x: 5, y: 1 } },
    { name: "spawn", tile: { x: 1, y: 4 } },
    { name: "exit", tile: { x: 6, y: 1 } },
  ];
}

type Recording = {
  readonly world: PixelWorld;
  readonly places: { actorId: string; tile: TilePoint }[];
  readonly moves: { actorId: string; path: TilePoint[] }[];
  readonly effects: { actorId: string; effect: PixelEffect | null }[];
  readonly animations: { actorId: string; animation: string }[];
  readonly sequence: string[];
  destroyed: boolean;
};

function recordingWorld(points: readonly NamedPoint[]): Recording {
  const places: Recording["places"] = [];
  const moves: Recording["moves"] = [];
  const effects: Recording["effects"] = [];
  const animations: Recording["animations"] = [];
  const sequence: Recording["sequence"] = [];
  const tiles = new Map<string, TilePoint>();
  const pointTiles = new Map(points.map((point) => [point.name, point.tile]));
  const recording: Recording = {
    places,
    moves,
    effects,
    animations,
    sequence,
    destroyed: false,
    world: {
      placeActor(actorId, next) {
        const copy = { x: next.x, y: next.y };
        tiles.set(actorId, copy);
        places.push({ actorId, tile: copy });
        sequence.push(`placeActor:${actorId}`);
      },
      moveActor(actorId, path) {
        const copy = path.map((step) => ({ x: step.x, y: step.y }));
        const end = copy[copy.length - 1];
        if (end !== undefined) {
          tiles.set(actorId, end);
        }
        moves.push({ actorId, path: copy });
      },
      setIcon() {},
      setLabel() {},
      setBubble() {},
      setEffect(actorId, effect) {
        effects.push({ actorId, effect });
      },
      setAnimation(actorId, animation) {
        animations.push({ actorId, animation });
        sequence.push(`setAnimation:${actorId}`);
      },
      destroy() {
        recording.destroyed = true;
      },
      pointNames: points.map((point) => point.name),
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
      collision: openGrid(10, 8),
      tileOf(name) {
        const found = pointTiles.get(name);
        if (found === undefined) {
          return null;
        }
        return { x: found.x, y: found.y };
      },
      actorTile(actorId) {
        const found = tiles.get(actorId);
        if (found === undefined) {
          return null;
        }
        return { x: found.x, y: found.y };
      },
    },
  };
  return recording;
}

function openGrid(width: number, height: number): CollisionGrid {
  return {
    width,
    height,
    blocked: Array.from({ length: height }, () =>
      Array.from({ length: width }, () => false),
    ),
  };
}
