import { describe, expect, it } from "vitest";

import { variantIndex } from "./variant-index";

describe("variantIndex (REQ-17)", () => {
  it("gives main, worker-a, and worker-b variants 0, 1, and 2", () => {
    const actors = ["main", "worker-a", "worker-b"];

    expect(variantIndex("main", actors, 5)).toBe(0);
    expect(variantIndex("worker-a", actors, 5)).toBe(1);
    expect(variantIndex("worker-b", actors, 5)).toBe(2);
  });

  it("gives every actor variant 0 when the theme has one variant", () => {
    const actors = ["main", "worker-a"];

    expect(variantIndex("main", actors, 1)).toBe(0);
    expect(variantIndex("worker-a", actors, 1)).toBe(0);
  });

  it("wraps a later cast index with modulo variantCount", () => {
    const actors = ["main", "a", "b", "c", "d", "e"];

    expect(variantIndex("d", actors, 5)).toBe(4);
    expect(variantIndex("e", actors, 5)).toBe(0);
  });
});
