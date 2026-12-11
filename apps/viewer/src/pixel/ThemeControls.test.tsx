// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ThemeControls } from "./ThemeControls";

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

describe("ThemeControls", () => {
  it("REQ-18: a selector change writes map and character on the URL", () => {
    const onChange = vi.fn();
    render(
      <ThemeControls
        view="pixel"
        mapId="masmorra"
        characterId="ninja"
        maps={["escritorio", "masmorra"]}
        characters={["ninja"]}
        onChange={onChange}
      />,
    );

    fireEvent.change(screen.getByLabelText("Map"), {
      target: { value: "escritorio" },
    });

    expect(window.location.search).toContain("map=escritorio");
    expect(window.location.search).toContain("char=ninja");
    expect(window.location.search).toContain("view=pixel");
    expect(onChange).toHaveBeenCalledWith({
      view: "pixel",
      mapId: "escritorio",
      characterId: "ninja",
    });
  });

  it("writes view=swimlane when the view control changes", () => {
    render(
      <ThemeControls
        view="pixel"
        mapId="escritorio"
        characterId="ninja"
        maps={["escritorio"]}
        characters={["ninja"]}
        onChange={() => {}}
      />,
    );

    fireEvent.change(screen.getByLabelText("View"), {
      target: { value: "swimlane" },
    });

    expect(window.location.search).toContain("view=swimlane");
    expect((screen.getByLabelText("View") as HTMLSelectElement).value).toBe(
      "pixel",
    );
  });
});
