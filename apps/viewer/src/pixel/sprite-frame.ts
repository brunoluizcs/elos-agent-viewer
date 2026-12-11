import type { DirectionMap } from "./parse-theme";

export type PlaybackResolution = {
  readonly animation: string;
  readonly actorKept: boolean;
};

export type ResolvePlaybackInput = {
  readonly animation: string;
  readonly walkAvailable: boolean;
  readonly idleAvailable: boolean;
};

/**
 * Plays the requested animation when that sheet is loaded.
 * A missing sheet plays `idle`. A missing idle sheet still keeps the actor.
 */
export function resolvePlayback({
  animation,
  walkAvailable,
  idleAvailable,
}: ResolvePlaybackInput): PlaybackResolution {
  if (sheetReady(animation, walkAvailable, idleAvailable)) {
    return { animation, actorKept: true };
  }
  return { animation: "idle", actorKept: true };
}

export type MotionClipInput = {
  readonly moving: boolean;
  readonly sceneAnimation: string;
  readonly walkAvailable: boolean;
  readonly idleAvailable: boolean;
};

/** Walk while the actor is moving and that sheet loaded. Otherwise play the scene. */
export function motionClip({
  moving,
  sceneAnimation,
  walkAvailable,
  idleAvailable,
}: MotionClipInput): string {
  if (moving && walkAvailable) {
    return "walk";
  }
  return resolvePlayback({
    animation: sceneAnimation,
    walkAvailable,
    idleAvailable,
  }).animation;
}

export type FrameRowInput = {
  readonly dx: number;
  readonly dy: number;
  readonly directions: DirectionMap;
  readonly previousRow?: number;
};

/**
 * Row index for one step.
 * The larger axis wins. A tie uses the horizontal direction.
 * A zero step keeps `previousRow`, or `directions.down` when there is no previous row.
 */
export function frameRow({
  dx,
  dy,
  directions,
  previousRow,
}: FrameRowInput): number {
  const horizontal = rowForAxis(dx, directions.right, directions.left);
  const vertical = rowForAxis(dy, directions.down, directions.up);

  if (horizontal !== undefined && vertical !== undefined) {
    if (Math.abs(dx) >= Math.abs(dy)) {
      return horizontal;
    }
    return vertical;
  }
  if (horizontal !== undefined) {
    return horizontal;
  }
  if (vertical !== undefined) {
    return vertical;
  }
  if (previousRow !== undefined) {
    return previousRow;
  }
  return directions.down;
}

function sheetReady(
  animation: string,
  walkAvailable: boolean,
  idleAvailable: boolean,
): boolean {
  if (animation === "walk") {
    return walkAvailable;
  }
  if (animation === "idle") {
    return idleAvailable;
  }
  return false;
}

function rowForAxis(
  delta: number,
  positiveRow: number,
  negativeRow: number,
): number | undefined {
  if (!Number.isFinite(delta) || delta === 0) {
    return undefined;
  }
  if (delta > 0) {
    return positiveRow;
  }
  return negativeRow;
}
