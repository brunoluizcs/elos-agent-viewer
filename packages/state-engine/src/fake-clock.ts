import type { Clock } from "./clock.js";

export type FakeClock = Clock & {
  advance(ms: number): void;
};

export function createFakeClock(startMs = 0): FakeClock {
  let current = startMs;

  return {
    now() {
      return current;
    },
    advance(ms) {
      current += ms;
    },
  };
}
