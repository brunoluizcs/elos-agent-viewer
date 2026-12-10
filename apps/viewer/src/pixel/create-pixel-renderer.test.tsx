import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { Scene } from "@agent-viewer/renderer-port";
import { describe, expect, it, vi } from "vitest";

import { createPixelRenderer } from "./create-pixel-renderer";
import { createEasyStarPathfinder } from "./easystar-pathfinder";
import {
  bundledDefaultIcons,
  DEFAULT_ICON_IMAGE_URL,
  DEFAULT_ICON_JSON_URL,
  parseDefaultIconAtlas,
  phaserGameOptions,
  PIXEL_CANVAS_IMAGE_RENDERING,
} from "./phaser-world";
import type {
  CollisionGrid,
  NamedPoint,
  OverflowOffset,
  Pathfinder,
  PixelEffect,
  PixelWorld,
  TilePoint,
} from "./pixel-world";
import { readTiledMap } from "./read-tiled-map";
import * as presentSceneModule from "./present-scene";
import { timeWalk } from "./walk-timing";

const realPresentScene = presentSceneModule.presentScene;

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);

type MoveCall = {
  actorId: string;
  path: TilePoint[];
  durationMs: number;
  chain: boolean;
};

type PlaceCall = {
  actorId: string;
  tile: TilePoint;
};

type IconCall = {
  actorId: string;
  iconId: string;
};

type LabelCall = {
  actorId: string;
  label: string;
  hidden: boolean;
};

type BubbleCall = {
  actorId: string;
  visible: boolean;
};

type EffectCall = {
  actorId: string;
  effect: PixelEffect | null;
};

type AnimationCall = {
  actorId: string;
  animation: string;
};

type Recording = {
  world: PixelWorld;
  moves: MoveCall[];
  places: PlaceCall[];
  icons: IconCall[];
  labels: LabelCall[];
  bubbles: BubbleCall[];
  effects: EffectCall[];
  animations: AnimationCall[];
};

function scene(overrides: Partial<Scene> = {}): Scene {
  return {
    id: "scene-1",
    actor: "main",
    scene: "reading_file",
    targets: ["notes.txt"],
    startedAt: 0,
    minDuration: 600,
    status: "active",
    sourceEvents: ["jsonl-line-stays-out-of-the-world"],
    ...overrides,
  };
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

function copyTile(tile: TilePoint): TilePoint {
  return { x: tile.x, y: tile.y };
}

function recordingWorld(options: {
  readonly points: readonly NamedPoint[];
  readonly collision?: CollisionGrid;
  readonly starts?: Readonly<Record<string, TilePoint>>;
  readonly walkSpeed?: number;
  readonly overflowOffset?: OverflowOffset;
  readonly animationNames?: readonly string[];
  readonly mapIconOverrides?: Readonly<Record<string, string>>;
  readonly defaultIconIds?: Readonly<Record<string, string>>;
}): Recording {
  const moves: MoveCall[] = [];
  const places: PlaceCall[] = [];
  const icons: IconCall[] = [];
  const labels: LabelCall[] = [];
  const bubbles: BubbleCall[] = [];
  const effects: EffectCall[] = [];
  const animations: AnimationCall[] = [];
  const tiles = new Map<string, TilePoint>();
  for (const [actorId, tile] of Object.entries(options.starts ?? {})) {
    tiles.set(actorId, copyTile(tile));
  }
  const pointTiles = new Map(
    options.points.map((point) => [point.name, copyTile(point.tile)]),
  );

  const world: PixelWorld = {
    placeActor(actorId, tile) {
      const copy = copyTile(tile);
      tiles.set(actorId, copy);
      places.push({ actorId, tile: copy });
    },
    moveActor(actorId, path, durationMs, chain = false) {
      const copy = path.map((step) => copyTile(step));
      const end = copy[copy.length - 1];
      if (end !== undefined) {
        tiles.set(actorId, copyTile(end));
      }
      moves.push({ actorId, path: copy, durationMs, chain });
    },
    setIcon(actorId, iconId) {
      icons.push({ actorId, iconId });
    },
    setLabel(actorId, label, hidden) {
      labels.push({ actorId, label, hidden });
    },
    setBubble(actorId, visible) {
      bubbles.push({ actorId, visible });
    },
    setEffect(actorId, effect) {
      effects.push({ actorId, effect });
    },
    setAnimation(actorId, animation) {
      animations.push({ actorId, animation });
    },
    destroy() {
      tiles.clear();
    },
    pointNames: options.points.map((point) => point.name),
    walkSpeed: options.walkSpeed ?? 4,
    animationNames: options.animationNames ?? ["idle", "walk"],
    mapIconOverrides: options.mapIconOverrides ?? {},
    defaultIconIds: options.defaultIconIds ?? bundledDefaultIcons.ids,
    overflowOffset: options.overflowOffset ?? { x: 1, y: 0 },
    collision: options.collision ?? openGrid(12, 6),
    tileOf(name) {
      const tile = pointTiles.get(name);
      return tile === undefined ? null : copyTile(tile);
    },
    actorTile(actorId) {
      const tile = tiles.get(actorId);
      return tile === undefined ? null : copyTile(tile);
    },
  };

  return { world, moves, places, icons, labels, bubbles, effects, animations };
}

function scriptedPathfinder(): Pathfinder {
  return {
    findPath(_grid, from, to) {
      if (from.x === to.x && from.y === to.y) {
        return [];
      }
      return [copyTile(from), { x: from.x + 1, y: from.y }, copyTile(to)];
    },
  };
}

const STATION_POINTS: readonly NamedPoint[] = [
  { name: "read", tile: { x: 3, y: 1 } },
  { name: "edit", tile: { x: 4, y: 1 } },
  { name: "command", tile: { x: 5, y: 1 } },
  { name: "think", tile: { x: 4, y: 0 } },
  { name: "web", tile: { x: 5, y: 0 } },
  { name: "spawn", tile: { x: 0, y: 0 } },
  { name: "exit", tile: { x: 8, y: 0 } },
];

function stationPoints(): NamedPoint[] {
  return STATION_POINTS.map((point) => ({
    name: point.name,
    tile: copyTile(point.tile),
  }));
}

function stationTile(name: string): TilePoint {
  const found = STATION_POINTS.find((point) => point.name === name);
  if (found === undefined) {
    throw new Error(`Missing station ${name}`);
  }
  return copyTile(found.tile);
}

function endTile(path: readonly TilePoint[]): TilePoint | undefined {
  return path[path.length - 1];
}

const scene5: Scene = {
  id: "scene-5",
  actor: "subagent",
  scene: "thinking",
  targets: [],
  startedAt: 1800,
  minDuration: 600,
  status: "done",
  sourceEvents: [
    "call-98b09487-fe17-4967-af6f-dbd559df0747-1\nfc_292ba370-dbf5-464e-a2b3-d89750db8c4b_0",
  ],
};

describe("createPixelRenderer", () => {
  it("REQ-27: reading_file walks to the read station and a done render hops", () => {
    const recording = recordingWorld({
      points: stationPoints(),
      starts: { main: { x: 0, y: 1 } },
    });
    const renderer = createPixelRenderer(recording.world, scriptedPathfinder());
    const active = scene();

    renderer.render(active);

    expect(endTile(recording.moves[0]?.path ?? [])).toEqual(
      stationTile("read"),
    );
    expect(recording.icons[0]).toEqual({ actorId: "main", iconId: "read" });
    expect(recording.labels[0]).toEqual({
      actorId: "main",
      label: "notes.txt",
      hidden: false,
    });
    expect(JSON.stringify(recording.moves)).not.toContain(
      "jsonl-line-stays-out-of-the-world",
    );

    const movesAfterActive = recording.moves.length;
    renderer.render(active);
    expect(recording.moves).toHaveLength(movesAfterActive);
    expect(recording.places).toHaveLength(0);

    renderer.render({ ...active, status: "done" });

    expect(recording.effects).toContainEqual({
      actorId: "main",
      effect: "hop",
    });
    expect(recording.moves).toHaveLength(movesAfterActive);
    expect(recording.places.at(-1)?.tile).toEqual(stationTile("read"));
  });

  it("snaps with placeActor when the actor is already on the station", () => {
    const recording = recordingWorld({
      points: stationPoints(),
      starts: { main: copyTile(stationTile("read")) },
    });
    const renderer = createPixelRenderer(recording.world, scriptedPathfinder());

    renderer.render(scene());

    expect(recording.moves).toEqual([]);
    expect(recording.places).toEqual([
      { actorId: "main", tile: stationTile("read") },
    ]);
  });

  it("walks a new subagent through spawn then think, then to exit", () => {
    const recording = recordingWorld({
      points: stationPoints(),
      starts: { subagent: { x: 0, y: 2 } },
    });
    const renderer = createPixelRenderer(recording.world, scriptedPathfinder());
    const active: Scene = { ...scene5, status: "active" };
    const capped = timeWalk({
      tileCount: 2,
      walkSpeed: 4,
      minDurationMs: scene5.minDuration,
    });
    expect(capped).toEqual({ kind: "walk", durationMs: 300 });

    renderer.render(active);

    expect(recording.moves).toHaveLength(2);
    expect(endTile(recording.moves[0]?.path ?? [])).toEqual(
      stationTile("spawn"),
    );
    expect(recording.moves[0]?.chain).toBe(false);
    expect(recording.moves[0]?.durationMs).toBe(300);
    expect(recording.moves[1]?.path[0]).toEqual(stationTile("spawn"));
    expect(endTile(recording.moves[1]?.path ?? [])).toEqual(
      stationTile("think"),
    );
    expect(recording.moves[1]?.chain).toBe(true);
    expect(recording.moves[1]?.durationMs).toBe(300);
    expect(recording.bubbles).toContainEqual({
      actorId: "subagent",
      visible: true,
    });
    expect(recording.labels[0]).toEqual({
      actorId: "subagent",
      label: "thinking",
      hidden: true,
    });

    const movesAfterActive = recording.moves.length;
    renderer.render(active);
    expect(recording.moves).toHaveLength(movesAfterActive);

    renderer.render(scene5);

    expect(recording.moves).toHaveLength(3);
    expect(endTile(recording.moves[2]?.path ?? [])).toEqual(
      stationTile("exit"),
    );
    expect(recording.moves[2]?.chain).toBe(false);
    expect(recording.moves[2]?.durationMs).toBe(300);
    expect(recording.effects).toContainEqual({
      actorId: "subagent",
      effect: "hop",
    });
  });

  it("still flash-shakes and leaves through exit after the active snapshot", () => {
    const recording = recordingWorld({
      points: stationPoints(),
      starts: { subagent: { x: 0, y: 2 } },
    });
    const renderer = createPixelRenderer(recording.world, scriptedPathfinder());

    renderer.render({ ...scene5, status: "active" });
    const movesAfterActive = recording.moves.length;
    renderer.render({ ...scene5, status: "failed" });

    expect(recording.moves.length).toBe(movesAfterActive + 1);
    expect(endTile(recording.moves.at(-1)?.path ?? [])).toEqual(
      stationTile("exit"),
    );
    expect(recording.moves.at(-1)?.durationMs).toBe(300);
    expect(recording.effects).toContainEqual({
      actorId: "subagent",
      effect: "flash-shake",
    });
  });

  it("lets a terminal non-main snapshot win over spawn and think", () => {
    const recording = recordingWorld({
      points: stationPoints(),
      starts: { subagent: { x: 0, y: 2 } },
    });
    const renderer = createPixelRenderer(recording.world, scriptedPathfinder());

    renderer.render(scene5);

    expect(recording.moves).toHaveLength(1);
    expect(endTile(recording.moves[0]?.path ?? [])).toEqual(
      stationTile("exit"),
    );
    expect(recording.moves[0]?.durationMs).toBe(300);
  });

  it("shakes a failed subagent on the way to exit and keeps main off exit", () => {
    const failedSubagent = recordingWorld({
      points: stationPoints(),
      starts: { subagent: { x: 1, y: 2 } },
    });
    createPixelRenderer(failedSubagent.world, scriptedPathfinder()).render({
      ...scene5,
      status: "failed",
    });

    expect(endTile(failedSubagent.moves[0]?.path ?? [])).toEqual(
      stationTile("exit"),
    );
    expect(failedSubagent.effects).toContainEqual({
      actorId: "subagent",
      effect: "flash-shake",
    });

    const failedMain = recordingWorld({
      points: stationPoints(),
      starts: { main: { x: 0, y: 1 } },
    });
    createPixelRenderer(failedMain.world, scriptedPathfinder()).render(
      scene({
        scene: "running_command",
        targets: ["pytest"],
        status: "failed",
      }),
    );

    expect(endTile(failedMain.moves[0]?.path ?? [])).toEqual(
      stationTile("command"),
    );
    expect(failedMain.effects).toContainEqual({
      actorId: "main",
      effect: "flash-shake",
    });
    expect(
      failedMain.moves.some(
        (move) =>
          endTile(move.path)?.x === stationTile("exit").x &&
          endTile(move.path)?.y === stationTile("exit").y,
      ),
    ).toBe(false);
  });

  it("places the actor when EasyStar cannot cross a blocked 3x3 grid", () => {
    const blocked: CollisionGrid = {
      width: 3,
      height: 3,
      blocked: [
        [true, true, true],
        [true, true, true],
        [true, true, true],
      ],
    };
    const finder = createEasyStarPathfinder();
    expect(finder.findPath(blocked, { x: 0, y: 0 }, { x: 2, y: 2 })).toEqual(
      [],
    );

    const recording = recordingWorld({
      points: [{ name: "read", tile: { x: 2, y: 2 } }],
      collision: blocked,
      starts: { main: { x: 0, y: 0 } },
    });
    createPixelRenderer(recording.world, finder).render(scene({ targets: [] }));

    expect(recording.moves).toEqual([]);
    expect(recording.places).toEqual([
      { actorId: "main", tile: { x: 2, y: 2 } },
    ]);
  });

  it("walks a tiny map to the read object's tile and avoids the collision tile", () => {
    const document = {
      width: 3,
      height: 3,
      tilewidth: 16,
      tileheight: 16,
      layers: [
        {
          type: "tilelayer",
          name: "collision",
          data: [0, 1, 0, 0, 0, 0, 0, 0, 0],
        },
        {
          type: "objectgroup",
          name: "stations",
          objects: [
            { name: "read", x: 16, y: 16 },
            { name: "spawn", x: 0, y: 0 },
            { name: "think", x: 0, y: 32 },
            { name: "exit", x: 32, y: 32 },
          ],
        },
      ],
    };
    const view = readTiledMap(document, {
      collisionLayer: "collision",
      objectLayer: "stations",
    });
    const readTile = view.points.find((point) => point.name === "read")?.tile;
    expect(readTile).toEqual({ x: 1, y: 1 });

    const recording = recordingWorld({
      points: view.points,
      collision: view.collision,
      starts: { main: { x: 0, y: 0 } },
    });
    createPixelRenderer(recording.world, createEasyStarPathfinder()).render(
      scene(),
    );

    const path = recording.moves[0]?.path ?? [];
    expect(endTile(path)).toEqual({ x: 1, y: 1 });
    expect(path).not.toContainEqual({ x: 1, y: 0 });
    expect(path).toEqual([
      { x: 0, y: 0 },
      { x: 0, y: 1 },
      { x: 1, y: 1 },
    ]);
    const timed = timeWalk({
      tileCount: 2,
      walkSpeed: 4,
      minDurationMs: 600,
    });
    expect(timed).toEqual({ kind: "walk", durationMs: 300 });
    expect(recording.moves[0]?.durationMs).toBe(300);
  });

  it("passes bundled default icon ids and lets a map override win", () => {
    const parsed: unknown = JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, "themes", "default-icons", "icons.json"),
        "utf8",
      ),
    );
    const atlas = parseDefaultIconAtlas(parsed);
    expect(atlas.ids).toEqual(bundledDefaultIcons.ids);
    expect(atlas.frames.read).toBe(0);
    expect(atlas.frames["?"]).toBe(5);
    expect(DEFAULT_ICON_IMAGE_URL).toBe("/themes/default-icons/icons.png");
    expect(DEFAULT_ICON_JSON_URL).toBe("/themes/default-icons/icons.json");
    expect(phaserGameOptions.pixelArt).toBe(true);
    expect(PIXEL_CANVAS_IMAGE_RENDERING).toBe("pixelated");

    const withAtlas = recordingWorld({
      points: stationPoints(),
      starts: { main: { x: 0, y: 1 } },
      defaultIconIds: atlas.ids,
    });
    createPixelRenderer(withAtlas.world, scriptedPathfinder()).render(scene());
    expect(withAtlas.icons[0]).toEqual({ actorId: "main", iconId: "read" });

    const withOverride = recordingWorld({
      points: stationPoints(),
      starts: { main: { x: 0, y: 1 } },
      defaultIconIds: atlas.ids,
      mapIconOverrides: { read: "desk-read" },
    });
    createPixelRenderer(withOverride.world, scriptedPathfinder()).render(
      scene(),
    );
    expect(withOverride.icons[0]).toEqual({
      actorId: "main",
      iconId: "desk-read",
    });
  });

  it("REQ-32: render forwards a spied walk animation through setAnimation", () => {
    const spy = vi
      .spyOn(presentSceneModule, "presentScene")
      .mockImplementation((input, context) => ({
        ...realPresentScene(input, context),
        animation: "walk",
      }));
    try {
      const recording = recordingWorld({
        points: stationPoints(),
        starts: { main: { x: 0, y: 1 } },
      });
      createPixelRenderer(recording.world, scriptedPathfinder()).render(
        scene({ scene: "reading_file", status: "active" }),
      );
      expect(recording.animations).toEqual([
        { actorId: "main", animation: "walk" },
      ]);
    } finally {
      spy.mockRestore();
    }
  });

  it("REQ-32: a reading_file render records idle when idle and walk are named", () => {
    const recording = recordingWorld({
      points: stationPoints(),
      starts: { main: { x: 0, y: 1 } },
      animationNames: ["idle", "walk"],
    });
    createPixelRenderer(recording.world, scriptedPathfinder()).render(
      scene({ scene: "reading_file", status: "active" }),
    );
    expect(recording.animations).toEqual([
      { actorId: "main", animation: "idle" },
    ]);
  });

  it("REQ-34: a non-main actor seeded at think does not return to spawn", () => {
    const think = { x: 4, y: 0 };
    const spawn = { x: 0, y: 0 };
    const recording = recordingWorld({
      points: stationPoints(),
      starts: { "worker-a": think },
    });
    const snapshot = scene({
      id: "worker-think",
      actor: "worker-a",
      scene: "thinking",
      targets: [],
      status: "active",
    });
    expect(snapshot).not.toHaveProperty("placement");
    const renderer = createPixelRenderer(recording.world, scriptedPathfinder());
    expect(recording.moves).toEqual([]);
    renderer.rememberPlacement("worker-a", "think", think);
    expect(recording.moves).toEqual([]);
    renderer.render(snapshot);

    const visited = [
      ...recording.places.map((call) => call.tile),
      ...recording.moves.flatMap((call) => call.path),
    ];
    expect(visited).not.toContainEqual(spawn);
    const lastPlace = recording.places[recording.places.length - 1];
    const lastMove = recording.moves[recording.moves.length - 1];
    const destination =
      lastMove?.path[lastMove.path.length - 1] ?? lastPlace?.tile;
    expect(destination).toEqual(think);
  });

  it("REQ-34: main seeded at read leaves read_2 for the next reader", () => {
    const read = { x: 3, y: 1 };
    const read2 = { x: 6, y: 1 };
    const think = { x: 4, y: 0 };
    const recording = recordingWorld({
      points: [...stationPoints(), { name: "read_2", tile: read2 }],
      starts: { main: read, "worker-a": think },
    });
    const snapshot = scene({
      id: "worker-read",
      actor: "worker-a",
      scene: "reading_file",
      targets: ["notes.txt"],
      status: "active",
    });
    expect(snapshot).not.toHaveProperty("placement");
    const renderer = createPixelRenderer(recording.world, scriptedPathfinder());
    expect(recording.moves).toEqual([]);
    renderer.rememberPlacement("main", "read", read);
    renderer.rememberPlacement("worker-a", "think", think);
    expect(recording.moves).toEqual([]);
    renderer.render(snapshot);

    const lastMove = recording.moves[recording.moves.length - 1];
    const lastPlace = recording.places[recording.places.length - 1];
    const destination =
      lastMove?.path[lastMove.path.length - 1] ?? lastPlace?.tile;
    expect(destination).toEqual(read2);
  });
});

const CORE_PACKAGES = [
  "packages/renderer-port",
  "packages/domain",
  "packages/state-engine",
  "packages/adapter-cursor",
];

const SOURCE_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".mjs", ".cjs"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function walkFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) {
    return [];
  }
  const found: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist") {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...walkFiles(full));
      continue;
    }
    if (SOURCE_EXTENSIONS.has(path.extname(entry.name))) {
      found.push(full);
    }
  }
  return found;
}

function importSpecifiers(source: string): string[] {
  const found: string[] = [];
  const patterns = [
    /(?:import|export)\s+(?:type\s+)?(?:[\w*{}\s,]+?\s+from\s+)?["']([^"']+)["']/g,
    /import\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      const specifier = match[1];
      if (specifier !== undefined) {
        found.push(specifier);
      }
    }
  }
  return found;
}

function isViewLibrary(specifier: string): boolean {
  return (
    specifier === "phaser" ||
    specifier === "easystarjs" ||
    specifier.startsWith("phaser/") ||
    specifier.startsWith("easystarjs/")
  );
}

function dependencyNames(packageJsonPath: string): string[] {
  const parsed: unknown = JSON.parse(fs.readFileSync(packageJsonPath, "utf8"));
  if (!isRecord(parsed)) {
    return [];
  }
  const names: string[] = [];
  for (const field of ["dependencies", "devDependencies", "peerDependencies"]) {
    const block = parsed[field];
    if (!isRecord(block)) {
      continue;
    }
    names.push(...Object.keys(block));
  }
  return names;
}

describe("pixel stack boundaries", () => {
  it("NFR-3: core packages do not import phaser or easystarjs", () => {
    const hits: string[] = [];
    for (const root of CORE_PACKAGES) {
      const packageJson = path.join(repoRoot, root, "package.json");
      for (const name of dependencyNames(packageJson)) {
        if (isViewLibrary(name)) {
          hits.push(`${root}/package.json ${name}`);
        }
      }
      for (const file of walkFiles(path.join(repoRoot, root))) {
        const source = fs.readFileSync(file, "utf8");
        for (const specifier of importSpecifiers(source)) {
          if (isViewLibrary(specifier)) {
            hits.push(`${path.relative(repoRoot, file)} ${specifier}`);
          }
        }
      }
    }
    expect(hits).toEqual([]);
  });

  it("imports phaser only from phaser-world and easystarjs only from its adapter", () => {
    const phaserFiles = new Set<string>();
    const easyFiles = new Set<string>();
    for (const file of walkFiles(
      path.join(repoRoot, "apps", "viewer", "src"),
    )) {
      const relative = path.relative(repoRoot, file).split(path.sep).join("/");
      const source = fs.readFileSync(file, "utf8");
      for (const specifier of importSpecifiers(source)) {
        if (specifier === "phaser" || specifier.startsWith("phaser/")) {
          phaserFiles.add(relative);
        }
        if (specifier === "easystarjs" || specifier.startsWith("easystarjs/")) {
          easyFiles.add(relative);
        }
      }
    }
    expect([...phaserFiles]).toEqual(["apps/viewer/src/pixel/phaser-world.ts"]);
    expect([...easyFiles]).toEqual([
      "apps/viewer/src/pixel/easystar-pathfinder.ts",
    ]);
  });
});
