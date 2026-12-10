import type {
  Renderer,
  SceneChange,
  SceneStatus,
} from "@agent-viewer/renderer-port";

import { assignSlots, resolveStation } from "./assign-slots";
import type { Pathfinder, PixelWorld, TilePoint } from "./pixel-world";
import { presentScene } from "./present-scene";
import { timeWalk } from "./walk-timing";

/** `Renderer` plus the hydration seed. The port stays `{ render }`. */
export type PixelRenderer = Renderer & {
  rememberPlacement(actorId: string, station: string, tile: TilePoint): void;
};

type ActorMemory = {
  hasEarlierScene: boolean;
  currentTargetStation: string | null;
  tile: TilePoint | null;
  resolvedStation: string | null;
};

/**
 * `Renderer` over a world port. Movement comes from `presentScene`, named points,
 * and `timeWalk`. This function does not read a placement field.
 */
export function createPixelRenderer(
  world: PixelWorld,
  pathfinder: Pathfinder,
): PixelRenderer {
  const rendered = new Map<string, SceneStatus>();
  const actors = new Map<string, ActorMemory>();

  function remember(actorId: string): ActorMemory {
    const existing = actors.get(actorId);
    if (existing !== undefined) {
      return existing;
    }
    const created: ActorMemory = {
      hasEarlierScene: false,
      currentTargetStation: null,
      tile: world.actorTile(actorId),
      resolvedStation: null,
    };
    actors.set(actorId, created);
    return created;
  }

  function destinationTile(actorId: string, station: string): TilePoint | null {
    const resolved = resolveStation(station, world.pointNames);
    const stationName = resolved.station;
    if (stationName === null) {
      return null;
    }

    const seated: string[] = [];
    for (const [id, memory] of actors) {
      if (id !== actorId && memory.resolvedStation === stationName) {
        seated.push(id);
      }
    }
    seated.sort((left, right) => left.localeCompare(right));

    const ordered = [...seated, actorId];
    const slots = assignSlots(
      ordered.map(() => ({ station: stationName })),
      world.pointNames,
      world.overflowOffset,
    );
    const slot = slots[ordered.length - 1];
    if (slot === undefined || slot.pointName === "") {
      return null;
    }
    const base = world.tileOf(slot.pointName);
    if (base === null) {
      return null;
    }

    const memory = actors.get(actorId);
    if (memory !== undefined) {
      memory.resolvedStation = stationName;
    }

    return {
      x: base.x + slot.offset.x,
      y: base.y + slot.offset.y,
    };
  }

  function walkTo(
    actorId: string,
    destination: TilePoint,
    minDurationMs: number,
    chain: boolean,
    memory: ActorMemory,
  ): boolean {
    const from = memory.tile;
    if (from === null) {
      world.placeActor(actorId, destination);
      memory.tile = destination;
      return false;
    }

    let path: readonly TilePoint[];
    try {
      path = pathfinder.findPath(world.collision, from, destination);
    } catch {
      path = [];
    }

    const tileCount = path.length > 1 ? path.length - 1 : 0;
    const timing = timeWalk({
      tileCount,
      walkSpeed: world.walkSpeed,
      minDurationMs,
    });

    if (path.length === 0 || timing.kind === "snap") {
      world.placeActor(actorId, destination);
      memory.tile = destination;
      return false;
    }

    world.moveActor(actorId, path, timing.durationMs, chain);
    const end = path[path.length - 1];
    memory.tile = end ?? destination;
    return true;
  }

  return {
    render(change: SceneChange): void {
      if (rendered.get(change.id) === change.status) {
        return;
      }
      rendered.set(change.id, change.status);

      const memory = remember(change.actor);
      const presentation = presentScene(change, {
        pointNames: world.pointNames,
        animationNames: world.animationNames,
        mapIconOverrides: world.mapIconOverrides,
        defaultIconIds: world.defaultIconIds,
        hasEarlierScene: memory.hasEarlierScene,
        currentTargetStation: memory.currentTargetStation,
      });

      world.setAnimation(change.actor, presentation.animation);
      world.setIcon(change.actor, presentation.icon);
      world.setLabel(
        change.actor,
        presentation.label,
        presentation.overlay.labelHidden,
      );
      world.setBubble(change.actor, presentation.bubble);
      world.setEffect(change.actor, presentation.effect);

      let chain = false;
      for (const station of presentation.stations) {
        const tile = destinationTile(change.actor, station);
        if (tile === null) {
          continue;
        }
        chain = walkTo(change.actor, tile, change.minDuration, chain, memory);
        memory.currentTargetStation = station;
      }

      memory.hasEarlierScene = true;
    },
    rememberPlacement(actorId, station, tile) {
      const memory = remember(actorId);
      memory.hasEarlierScene = true;
      memory.currentTargetStation = station;
      memory.resolvedStation = resolveStation(
        station,
        world.pointNames,
      ).station;
      memory.tile = { x: tile.x, y: tile.y };
    },
  };
}
