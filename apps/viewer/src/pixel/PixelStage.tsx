import type { Renderer, Scene } from "@agent-viewer/renderer-port";
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";

import { assignSlots, resolveStation } from "./assign-slots";
import { frameCamera, type PixelRect, type PixelSize } from "./camera-frame";
import {
  createPixelRenderer,
  type PixelRenderer,
} from "./create-pixel-renderer";
import { createEasyStarPathfinder } from "./easystar-pathfinder";
import { hydrateScenes } from "./hydrate-view";
import type { Pathfinder, PixelWorld, TilePoint } from "./pixel-world";
import { createPhaserWorld } from "./phaser-world";
import { snapshotsAt } from "./playback-clock";
import { presentScene, type PresentSceneContext } from "./present-scene";
import type { CharacterTheme, MapTheme } from "./parse-theme";

export type PixelEntry = "play" | "hydrate";

type PixelStageProps = {
  readonly scenes: readonly Scene[];
  readonly timeMs: number;
  readonly map: MapTheme;
  readonly character: CharacterTheme;
  readonly mapBaseUrl?: string;
  readonly characterBaseUrl?: string;
  /** `hydrate` places actors on the current station. `play` walks through render. */
  readonly entry?: PixelEntry;
  /** Tests pass a world so jsdom never boots WebGL. */
  readonly world?: PixelWorld;
  readonly pathfinder?: Pathfinder;
  readonly mapPixels?: PixelSize;
  readonly viewportPixels?: PixelSize;
};

type StageSession = {
  readonly world: PixelWorld;
  readonly renderer: PixelRenderer;
  /** `${id}\\0${status}` pairs already placed or rendered for this world. */
  readonly applied: Set<string>;
  introduced: boolean;
};

type Pan = { readonly x: number; readonly y: number };

type Drag = {
  readonly pointerId: number;
  readonly x: number;
  readonly y: number;
  readonly originX: number;
  readonly originY: number;
};

const DEFAULT_ICON_IDS: Readonly<Record<string, string>> = {
  read: "read",
  edit: "edit",
  command: "command",
  think: "think",
  web: "web",
};

export function PixelStage({
  scenes,
  timeMs,
  map,
  character,
  mapBaseUrl,
  characterBaseUrl,
  entry = "play",
  world: worldProp,
  pathfinder,
  mapPixels: mapPixelsProp,
  viewportPixels,
}: PixelStageProps) {
  const sessionRef = useRef<StageSession | null>(null);
  const scenesRef = useRef(scenes);
  const timeRef = useRef(timeMs);
  const entryRef = useRef(entry);
  const parentRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const [epoch, setEpoch] = useState(0);
  const [loadedPixels, setLoadedPixels] = useState<PixelSize | null>(null);
  const [pan, setPan] = useState<Pan>({ x: 0, y: 0 });
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [measured, setMeasured] = useState<PixelSize | null>(null);
  const shellRef = useRef<HTMLElement | null>(null);

  scenesRef.current = scenes;
  timeRef.current = timeMs;
  entryRef.current = entry;

  useEffect(() => {
    if (viewportPixels !== undefined) {
      return;
    }
    const node = shellRef.current;
    if (node === null) {
      return;
    }
    const read = () => {
      if (node.clientWidth > 0 && node.clientHeight > 0) {
        setMeasured({ width: node.clientWidth, height: node.clientHeight });
      }
    };
    read();
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(read);
    observer.observe(node);
    return () => {
      observer.disconnect();
    };
  }, [viewportPixels]);

  useEffect(() => {
    let cancelled = false;
    let owned: PixelWorld | null = null;

    const start = (world: PixelWorld) => {
      if (cancelled) {
        world.destroy();
        return;
      }
      owned = world;
      const finder = pathfinder ?? createEasyStarPathfinder();
      sessionRef.current = {
        world,
        renderer: createPixelRenderer(world, finder),
        applied: new Set(),
        introduced: false,
      };
      setEpoch((current) => current + 1);
    };

    if (worldProp !== undefined) {
      start(worldProp);
    } else {
      void bootWorld(
        map,
        character,
        mapBaseUrl,
        characterBaseUrl,
        parentRef.current,
      ).then((booted) => {
        if (booted === null) {
          return;
        }
        if (cancelled) {
          booted.world.destroy();
          return;
        }
        if (booted.pixels !== null) {
          setLoadedPixels(booted.pixels);
        }
        start(booted.world);
      });
    }

    return () => {
      cancelled = true;
      owned?.destroy();
      sessionRef.current = null;
    };
  }, [worldProp, pathfinder, map, character, mapBaseUrl, characterBaseUrl]);

  useEffect(() => {
    const session = sessionRef.current;
    if (session === null) {
      return;
    }
    advance(session, scenes, timeMs, entry);
  }, [scenes, timeMs, entry, epoch]);

  const mapPixels = mapPixelsProp ??
    loadedPixels ?? {
      width: map.tileSize,
      height: map.tileSize,
    };
  const viewport = viewportPixels ?? measured ?? windowSize();
  const actors = visibleActors(scenes, timeMs);
  const frame = frameCamera({
    mapPixels,
    viewportPixels: viewport,
    themeScale: map.scale,
    actorBounds: actorBounds(
      sessionRef.current?.world ?? null,
      actors,
      map.tileSize,
    ),
    tileSize: map.tileSize,
  });
  const dragEnabled = frame.mode === "actors";
  const appliedPan = dragEnabled ? pan : { x: 0, y: 0 };
  const transform = dragEnabled
    ? `translate(${appliedPan.x}px, ${appliedPan.y}px) scale(${frame.scale})`
    : `scale(${frame.scale})`;

  useEffect(() => {
    if (dragEnabled) {
      return;
    }
    setPan((current) =>
      current.x === 0 && current.y === 0 ? current : { x: 0, y: 0 },
    );
  }, [dragEnabled]);

  function reveal(actor: string, label: string): void {
    setRevealed((current) => {
      if (current.has(actor)) {
        return current;
      }
      const next = new Set(current);
      next.add(actor);
      return next;
    });
    sessionRef.current?.world.setLabel(actor, label, false);
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>): void {
    if (!dragEnabled) {
      return;
    }
    dragRef.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      originX: pan.x,
      originY: pan.y,
    };
    const node = event.currentTarget;
    if (typeof node.setPointerCapture === "function") {
      try {
        node.setPointerCapture(event.pointerId);
      } catch {
        // jsdom does not implement pointer capture.
      }
    }
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>): void {
    const drag = dragRef.current;
    if (!dragEnabled || drag === null || drag.pointerId !== event.pointerId) {
      return;
    }
    setPan({
      x: drag.originX + event.clientX - drag.x,
      y: drag.originY + event.clientY - drag.y,
    });
  }

  function onPointerUp(event: ReactPointerEvent<HTMLDivElement>): void {
    if (dragRef.current?.pointerId === event.pointerId) {
      dragRef.current = null;
    }
  }

  return (
    <section
      ref={shellRef}
      aria-label="Pixel stage"
      data-testid="pixel-stage"
      data-camera={frame.mode}
      data-scale={String(frame.scale)}
      data-drag={dragEnabled ? "true" : "false"}
      style={{ imageRendering: "pixelated" }}
    >
      <div
        data-testid="pixel-camera"
        onPointerDown={dragEnabled ? onPointerDown : undefined}
        onPointerMove={dragEnabled ? onPointerMove : undefined}
        onPointerUp={dragEnabled ? onPointerUp : undefined}
        style={{
          overflow: "hidden",
          touchAction: dragEnabled ? "none" : "auto",
        }}
      >
        <div
          ref={parentRef}
          data-testid="pixel-parent"
          style={{
            width: mapPixels.width,
            height: mapPixels.height,
            transform,
            transformOrigin: "top left",
            imageRendering: "pixelated",
          }}
        />
      </div>
      <ul aria-label="Pixel actors">
        {actors.map((snapshot) => {
          const presentation = presentScene(
            snapshot,
            overlayContext(snapshot, scenes, character, map),
          );
          const isMain = snapshot.actor === "main";
          const labelVisible = isMain || revealed.has(snapshot.actor);
          return (
            <li key={snapshot.actor} data-actor={snapshot.actor}>
              {isMain ? (
                <div role="dialog" aria-label="Dialogue">
                  {presentation.label}
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    aria-label={snapshot.actor}
                    onMouseEnter={() => {
                      reveal(snapshot.actor, presentation.label);
                    }}
                    onClick={() => {
                      reveal(snapshot.actor, presentation.label);
                    }}
                  >
                    {presentation.overlay.name}
                  </button>
                  <span hidden={!labelVisible}>{presentation.label}</span>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function advance(
  session: StageSession,
  scenes: readonly Scene[],
  timeMs: number,
  entry: PixelEntry,
): void {
  if (!session.introduced) {
    session.introduced = true;
    if (entry === "hydrate") {
      hydrateWorld(
        session.world,
        scenes,
        timeMs,
        session.applied,
        session.renderer.rememberPlacement,
      );
      return;
    }
  }
  playSnapshots(session.renderer, scenes, timeMs, session.applied);
}

function playSnapshots(
  renderer: Renderer,
  scenes: readonly Scene[],
  timeMs: number,
  applied: Set<string>,
): void {
  for (const snapshot of snapshotsAt(scenes, timeMs)) {
    const key = snapshotKey(snapshot);
    if (applied.has(key)) {
      continue;
    }
    applied.add(key);
    renderer.render(snapshot);
  }
}

function snapshotKey(snapshot: Scene): string {
  return `${snapshot.id}\u0000${snapshot.status}`;
}

/**
 * Places each actor on the current station. Does not call `moveActor` and does
 * not copy `placement` onto the scene. A non-main actor remains until playback
 * renders the terminal snapshot, which walks to exit.
 */
function hydrateWorld(
  world: PixelWorld,
  scenes: readonly Scene[],
  timeMs: number,
  applied: Set<string>,
  rememberPlacement: PixelRenderer["rememberPlacement"],
): void {
  for (const snapshot of snapshotsAt(scenes, timeMs)) {
    applied.add(snapshotKey(snapshot));
  }
  const seatedAt = new Map<string, string[]>();
  for (const entry of hydrateScenes(scenes, timeMs)) {
    const scene = entry.scene;
    const presentation = presentScene(
      scene,
      presentationContext(world, scenes, scene),
    );
    world.setIcon(scene.actor, presentation.icon);
    world.setLabel(
      scene.actor,
      presentation.label,
      presentation.overlay.labelHidden,
    );
    world.setBubble(scene.actor, presentation.bubble);
    world.setEffect(scene.actor, presentation.effect);
    world.setAnimation(scene.actor, presentation.animation);
    const station = stationToPlace(presentation.stations);
    if (station !== null) {
      const resolved = resolveStation(station, world.pointNames).station;
      if (resolved !== null) {
        const seated = seatedAt.get(resolved) ?? [];
        const tile = tileForActor(world, resolved, scene.actor, seated);
        if (tile !== null) {
          world.placeActor(scene.actor, tile);
          rememberPlacement(scene.actor, resolved, tile);
          seatedAt.set(resolved, [...seated, scene.actor]);
        }
      }
    }
  }
}

function stationToPlace(stations: readonly string[]): string | null {
  if (stations.length === 0) {
    return null;
  }
  if (stations.length === 1) {
    return stations[0] ?? null;
  }
  return stations[stations.length - 1] ?? null;
}

function tileForActor(
  world: PixelWorld,
  station: string,
  actorId: string,
  already: readonly string[],
): TilePoint | null {
  const actors = [...already, actorId];
  const slots = assignSlots(
    actors.map(() => ({ station })),
    world.pointNames,
    world.overflowOffset,
  );
  const slot = slots[actors.length - 1];
  if (slot === undefined || slot.pointName.length === 0) {
    return null;
  }
  const base = world.tileOf(slot.pointName);
  if (base === null) {
    return null;
  }
  return {
    x: base.x + slot.offset.x,
    y: base.y + slot.offset.y,
  };
}

function presentationContext(
  world: PixelWorld,
  scenes: readonly Scene[],
  scene: Scene,
): PresentSceneContext {
  return {
    pointNames: world.pointNames,
    animationNames: world.animationNames,
    mapIconOverrides: world.mapIconOverrides,
    defaultIconIds: world.defaultIconIds,
    hasEarlierScene: hasEarlierScene(scenes, scene),
    currentTargetStation: null,
  };
}

function overlayContext(
  snapshot: Scene,
  scenes: readonly Scene[],
  character: CharacterTheme,
  map: MapTheme,
): PresentSceneContext {
  return {
    pointNames: [],
    animationNames: Object.keys(character.animations),
    mapIconOverrides: map.icons ?? {},
    defaultIconIds: DEFAULT_ICON_IDS,
    hasEarlierScene: hasEarlierScene(scenes, snapshot),
    currentTargetStation: null,
  };
}

function hasEarlierScene(scenes: readonly Scene[], scene: Scene): boolean {
  return scenes.some(
    (other) => other.actor === scene.actor && other.startedAt < scene.startedAt,
  );
}

function visibleActors(scenes: readonly Scene[], timeMs: number): Scene[] {
  const latest = new Map<string, Scene>();
  for (const snapshot of snapshotsAt(scenes, timeMs)) {
    latest.set(snapshot.actor, snapshot);
  }
  return [...latest.values()].sort((left, right) => {
    if (left.actor === "main") {
      return -1;
    }
    if (right.actor === "main") {
      return 1;
    }
    return left.actor.localeCompare(right.actor);
  });
}

function actorBounds(
  world: PixelWorld | null,
  actors: readonly Scene[],
  tileSize: number,
): PixelRect {
  if (world === null) {
    return { x: 0, y: 0, width: tileSize, height: tileSize };
  }
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let any = false;
  for (const actor of actors) {
    const tile = world.actorTile(actor.actor);
    if (tile === null) {
      continue;
    }
    any = true;
    const x = tile.x * tileSize;
    const y = tile.y * tileSize;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + tileSize);
    maxY = Math.max(maxY, y + tileSize);
  }
  if (!any) {
    return { x: 0, y: 0, width: tileSize, height: tileSize };
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

function windowSize(): PixelSize {
  const width = window.innerWidth > 0 ? window.innerWidth : 1024;
  const height = window.innerHeight > 0 ? window.innerHeight : 768;
  return { width, height };
}

type BootedWorld = {
  readonly world: PixelWorld;
  readonly pixels: PixelSize | null;
};

async function bootWorld(
  map: MapTheme,
  character: CharacterTheme,
  mapBaseUrl: string | undefined,
  characterBaseUrl: string | undefined,
  parent: HTMLElement | null,
): Promise<BootedWorld | null> {
  const rawBase = mapBaseUrl ?? `/themes/${encodeURIComponent(map.id)}`;
  const base = rawBase.endsWith("/") ? rawBase.slice(0, -1) : rawBase;
  const rawCharacterBase =
    characterBaseUrl ?? `/themes/${encodeURIComponent(character.id)}`;
  const characterBase = rawCharacterBase.endsWith("/")
    ? rawCharacterBase.slice(0, -1)
    : rawCharacterBase;
  const url = `${base}/${encodeURIComponent(map.tiledFile)}`;
  let document: unknown;
  try {
    const response = await fetch(url);
    if (!response.ok) {
      console.warn(`Could not load map ${url}.`);
      return null;
    }
    document = await response.json();
  } catch {
    console.warn(`Could not load map ${url}.`);
    return null;
  }
  try {
    const world = createPhaserWorld({
      parent: parent ?? undefined,
      mapDocument: document,
      mapBaseUrl: base,
      character,
      characterBaseUrl: characterBase,
      collisionLayer: map.collisionLayer,
      objectLayer: map.objectLayer,
      walkSpeed: map.walkSpeed,
      overflowOffset: map.overflowOffset,
      animationNames: Object.keys(character.animations),
      mapIconOverrides: map.icons ?? {},
    });
    return { world, pixels: pixelsFromDocument(document) };
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    console.warn(`Could not open the pixel world (${message}).`);
    return null;
  }
}

function pixelsFromDocument(document: unknown): PixelSize | null {
  if (!isRecord(document)) {
    return null;
  }
  const width = document.width;
  const height = document.height;
  const tileWidth = document.tilewidth;
  const tileHeight = document.tileheight;
  if (!isPositiveInteger(width) || !isPositiveInteger(height)) {
    return null;
  }
  const tw = isPositiveInteger(tileWidth) ? tileWidth : 1;
  const th = isPositiveInteger(tileHeight) ? tileHeight : 1;
  return { width: width * tw, height: height * th };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1;
}
