import { describe, expect, it } from "vitest";

import {
  assignSlots,
  resolveStation,
  type SlotAssignment,
} from "./assign-slots";

const DEFAULT_OFFSET = { x: 1, y: 0 };

describe("resolveStation (REQ-3)", () => {
  it("falls back to think when the requested station has no point", () => {
    const pointNames = ["read", "edit", "think"];
    expect(resolveStation("web", pointNames)).toEqual({ station: "think" });
  });

  it("returns the station when its point exists", () => {
    const pointNames = ["read", "web", "think"];
    expect(resolveStation("web", pointNames)).toEqual({ station: "web" });
  });

  it("returns an empty destination when think is also missing", () => {
    const pointNames = ["read", "edit"];
    expect(resolveStation("web", pointNames)).toEqual({ station: null });
    expect(() => resolveStation("web", pointNames)).not.toThrow();
  });
});

describe("assignSlots (REQ-8, NFR-2)", () => {
  function actor(station: string) {
    return { station };
  }

  it("places two actors on distinct point names when a second slot exists", () => {
    const pointNames = ["think", "think_2"];
    const slots = assignSlots(
      [actor("think"), actor("think")],
      pointNames,
      DEFAULT_OFFSET,
    );
    expect(slots[0].pointName).toBe("think");
    expect(slots[1].pointName).toBe("think_2");
    expect(slots[0].overflowSteps).toBe(0);
    expect(slots[1].overflowSteps).toBe(0);
  });

  it("applies a non-zero overflow multiple on the third actor when only one point exists", () => {
    const pointNames = ["think"];
    const slots = assignSlots(
      [actor("think"), actor("think"), actor("think")],
      pointNames,
      DEFAULT_OFFSET,
    );
    expect(slots[0].overflowSteps).toBe(0);
    expect(slots[0].offset).toEqual({ x: 0, y: 0 });
    expect(slots[1].overflowSteps).toBe(1);
    expect(slots[1].offset).toEqual({ x: 1, y: 0 });
    expect(slots[2].overflowSteps).toBe(2);
    expect(slots[2].offset).toEqual({ x: 2, y: 0 });
    slots.forEach((slot) => {
      expect(slot.pointName).toBe("think");
    });
  });

  it("breaks ties toward the lowest slot index", () => {
    const pointNames = ["think", "think_2", "think_3"];
    const firstWave = assignSlots(
      [actor("think"), actor("think"), actor("think")],
      pointNames,
      DEFAULT_OFFSET,
    );
    expect(firstWave.map((s) => s.pointName)).toEqual([
      "think",
      "think_2",
      "think_3",
    ]);

    const fourth = assignSlots(
      [
        actor("think"),
        actor("think"),
        actor("think"),
        actor("think"),
      ],
      pointNames,
      DEFAULT_OFFSET,
    )[3];
    expect(fourth.pointName).toBe("think");
    expect(fourth.overflowSteps).toBe(1);
  });

  it("exposes only named point and theme offset multiples (NFR-2)", () => {
    const slots = assignSlots(
      [actor("think"), actor("think")],
      ["think"],
      DEFAULT_OFFSET,
    );
    const slot: SlotAssignment = slots[1];
    expect(Object.keys(slot).sort()).toEqual([
      "offset",
      "overflowSteps",
      "pointName",
    ]);
    expect(slot.overflowSteps * DEFAULT_OFFSET.x).toBe(slot.offset.x);
    expect(slot.overflowSteps * DEFAULT_OFFSET.y).toBe(slot.offset.y);
  });
});