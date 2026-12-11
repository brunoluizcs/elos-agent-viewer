import { describe, expect, it } from "vitest";

import { parseView } from "./view-mode";

describe("parseView", () => {
  it("REQ-24: unknown view nope defaults to pixel", () => {
    expect(parseView("nope")).toBe("pixel");
  });

  it("REQ-24: missing view defaults to pixel", () => {
    expect(parseView(undefined)).toBe("pixel");
    expect(parseView(null)).toBe("pixel");
  });

  it("accepts swimlane", () => {
    expect(parseView("swimlane")).toBe("swimlane");
  });

  it("accepts pixel explicitly", () => {
    expect(parseView("pixel")).toBe("pixel");
  });
});
