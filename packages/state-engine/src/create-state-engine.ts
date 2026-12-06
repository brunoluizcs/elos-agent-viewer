import type { Clock } from "./clock.js";

export type StateEngineOptions = {
  clock: Clock;
};

export type StateEngine = {
  now(): number;
};

export function createStateEngine(options: StateEngineOptions): StateEngine {
  const { clock } = options;
  return {
    now() {
      return clock.now();
    },
  };
}
