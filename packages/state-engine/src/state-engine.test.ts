import { describe, expect, it } from "vitest";

import { createStateEngine, type Clock } from "./index.js";

function assertClockIsRequired(): void {
  // @ts-expect-error — createStateEngine requires an injected clock
  createStateEngine({});
}

describe("@agent-viewer/state-engine", () => {
  it("reports time from the injected clock", () => {
    const clock: Clock = {
      now: () => 1234,
    };
    const engine = createStateEngine({ clock });

    expect(engine.now()).toBe(1234);
  });

  it("requires clock in factory options at compile time", () => {
    expect(assertClockIsRequired).toBeTypeOf("function");
  });
});
