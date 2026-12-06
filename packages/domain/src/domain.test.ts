import { describe, expect, it } from "vitest";

import type { DomainEvent } from "./index.js";

describe("@agent-viewer/domain", () => {
  it("exports DomainEvent with id, kind, and at", () => {
    const event: DomainEvent = {
      id: "evt-1",
      kind: "message",
      at: 0,
    };

    expect(event).toEqual({
      id: "evt-1",
      kind: "message",
      at: 0,
    });
  });
});
