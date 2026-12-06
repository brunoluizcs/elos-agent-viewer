// @vitest-environment jsdom

import { describe, expect, it } from "vitest";

import { colorClassForScene } from "./scene-colors";

describe("colorClassForScene", () => {
  it("uses the reading class for reading_file", () => {
    const className = colorClassForScene("reading_file", "done");

    expect(className).toBe("scene-reading");
    expect(className).not.toBe("scene-neutral");
  });

  it("uses the neutral class for an unknown scene", () => {
    expect(() => colorClassForScene("no_such_kind", "active")).not.toThrow();
    expect(colorClassForScene("no_such_kind", "active")).toBe("scene-neutral");
  });

  it("uses the failure class for a failed command", () => {
    expect(colorClassForScene("running_command", "failed")).toBe(
      "scene-command-failure",
    );
  });

  it("uses the success class for a finished command", () => {
    expect(colorClassForScene("running_command", "done")).toBe(
      "scene-command-success",
    );
  });

  it("keeps the command class while a command is still active", () => {
    expect(colorClassForScene("running_command", "active")).toBe(
      "scene-command",
    );
  });

  it("maps known scene kinds to distinct classes", () => {
    const classes = [
      colorClassForScene("thinking", "done"),
      colorClassForScene("reading_file", "done"),
      colorClassForScene("editing_file", "done"),
      colorClassForScene("running_command", "active"),
      colorClassForScene("tool_call", "done"),
    ];

    expect(new Set(classes).size).toBe(classes.length);
    for (const className of classes) {
      expect(className).not.toBe("scene-neutral");
    }
  });
});
