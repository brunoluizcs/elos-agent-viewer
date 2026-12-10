/** Tile coordinate on the collision grid. */
export type TilePoint = {
  readonly x: number;
  readonly y: number;
};

/** Row-major collision grid. `blocked[y][x]` is true when the tile cannot be walked. */
export type CollisionGrid = {
  readonly width: number;
  readonly height: number;
  readonly blocked: readonly (readonly boolean[])[];
};

export type NamedPoint = {
  readonly name: string;
  readonly tile: TilePoint;
};

export type OverflowOffset = {
  readonly x: number;
  readonly y: number;
};

export type PixelEffect = "hop" | "flash-shake";

/**
 * Synchronous path. An empty list means there is no walk, and the renderer snaps.
 * The only implementation that may import `easystarjs` is `createEasyStarPathfinder`.
 */
export type Pathfinder = {
  findPath(
    grid: CollisionGrid,
    from: TilePoint,
    to: TilePoint,
  ): readonly TilePoint[];
};

/**
 * Screen port for one map. `render` talks to this and to `Pathfinder`, not to Phaser.
 * The fields are the theme facts `presentScene` and slot assignment need, so
 * `createPixelRenderer` stays a two-argument factory.
 */
export type PixelWorld = {
  placeActor(actorId: string, tile: TilePoint): void;
  /**
   * Walk `path` over `durationMs`.
   * `chain` false replaces any in-progress walk.
   * `chain` true appends, so the leg starts when the previous one arrives.
   */
  moveActor(
    actorId: string,
    path: readonly TilePoint[],
    durationMs: number,
    chain?: boolean,
  ): void;
  setIcon(actorId: string, iconId: string): void;
  setLabel(actorId: string, label: string, hidden: boolean): void;
  setBubble(actorId: string, visible: boolean): void;
  setEffect(actorId: string, effect: PixelEffect | null): void;
  /** Scene animation from `presentScene`. The world picks the sheet and the row. */
  setAnimation(actorId: string, animation: string): void;
  destroy(): void;

  readonly pointNames: readonly string[];
  readonly walkSpeed: number;
  readonly animationNames: readonly string[];
  readonly mapIconOverrides: Readonly<Record<string, string>>;
  readonly defaultIconIds: Readonly<Record<string, string>>;
  readonly overflowOffset: OverflowOffset;
  readonly collision: CollisionGrid;

  tileOf(name: string): TilePoint | null;
  actorTile(actorId: string): TilePoint | null;
};
