export const WALK_DEADLINE_RATIO = 0.5;

export type TimeWalkInput = {
  tileCount: number;
  walkSpeed: number;
  minDurationMs: number;
};

export type WalkTimingResult =
  | { kind: "snap" }
  | { kind: "walk"; durationMs: number };

export function timeWalk({
  tileCount,
  walkSpeed,
  minDurationMs,
}: TimeWalkInput): WalkTimingResult {
  if (tileCount === 0) {
    return { kind: "snap" };
  }

  const baseMs = (tileCount / walkSpeed) * 1000;
  const deadlineMs = WALK_DEADLINE_RATIO * minDurationMs;

  const durationMs = baseMs > deadlineMs ? deadlineMs : baseMs;
  return { kind: "walk", durationMs };
}