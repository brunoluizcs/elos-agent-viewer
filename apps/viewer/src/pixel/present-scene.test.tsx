import type { Scene } from "@agent-viewer/renderer-port";
import { describe, expect, it } from "vitest";

import { blockLabel } from "../timeline/layout";
import {
  presentScene,
  type PresentSceneContext,
  type ScenePresentation,
} from "./present-scene";

const knownScenes = [
  ["reading_file", "read"],
  ["editing_file", "edit"],
  ["running_command", "command"],
  ["thinking", "think"],
  ["tool_call", "web"],
] as const;

function scene(overrides: Partial<Scene> = {}): Scene {
  return {
    id: "scene-1",
    actor: "main",
    scene: "thinking",
    targets: [],
    startedAt: 0,
    minDuration: 600,
    status: "active",
    sourceEvents: [],
    ...overrides,
  };
}

function presentationContext(
  overrides: Partial<PresentSceneContext> = {},
): PresentSceneContext {
  return {
    pointNames: ["read", "edit", "command", "think", "web", "spawn", "exit"],
    animationNames: ["idle", "walk"],
    mapIconOverrides: {},
    defaultIconIds: {
      read: "read",
      edit: "edit",
      command: "command",
      think: "think",
      web: "web",
    },
    hasEarlierScene: true,
    currentTargetStation: null,
    ...overrides,
  };
}

function present(
  sceneOverrides: Partial<Scene> = {},
  contextOverrides: Partial<PresentSceneContext> = {},
): ScenePresentation {
  return presentScene(
    scene(sceneOverrides),
    presentationContext(contextOverrides),
  );
}

describe("presentScene", () => {
  it.each(knownScenes)("maps %s to station %s", (kind, station) => {
    const result = present({ actor: "main", scene: kind, status: "active" });

    expect(result.stations).toEqual([station]);
    expect(result.icon).toBe(station);
  });

  it("uses idle and ? for an unknown scene without throwing", () => {
    const input = scene({
      actor: "main",
      scene: "no_such_kind",
      status: "active",
    });
    const context = presentationContext();

    expect(() => presentScene(input, context)).not.toThrow();

    const result = presentScene(input, context);
    expect(result.animation).toBe("idle");
    expect(result.icon).toBe("?");
    expect(result.animationFallback).toBe(false);
  });

  it("uses idle when the character theme omits the scene animation", () => {
    const result = present(
      { scene: "reading_file" },
      { animationNames: ["idle", "walk"] },
    );

    expect(result.animation).toBe("idle");
    expect(result.animationFallback).toBe(false);
  });

  it("names idle and sets animationFallback when idle itself is missing", () => {
    const result = present(
      { scene: "reading_file" },
      { animationNames: ["walk"] },
    );

    expect(result.animation).toBe("idle");
    expect(result.animationFallback).toBe(true);
  });

  it("uses the scene name when the character theme lists that animation", () => {
    const result = present(
      { scene: "reading_file" },
      { animationNames: ["idle", "walk", "reading_file"] },
    );

    expect(result.animation).toBe("reading_file");
    expect(result.animationFallback).toBe(false);
  });

  it("retargets an in-progress walk to the new station, icon, and label", () => {
    const targets = ["pytest"];
    const result = present(
      {
        actor: "main",
        scene: "running_command",
        targets,
        status: "active",
      },
      {
        currentTargetStation: "read",
        hasEarlierScene: true,
        mapIconOverrides: { command: "theme-command" },
        defaultIconIds: { command: "atlas-command" },
      },
    );

    expect(result.stations).toEqual(["command"]);
    expect(result.icon).toBe("theme-command");
    expect(result.label).toBe("pytest");
    expect(result.label).toBe(blockLabel("running_command", targets));
  });

  it("returns the new station immediately when the actor already has a target", () => {
    const targets = ["pytest"];
    const result = present(
      {
        actor: "worker-a",
        scene: "running_command",
        targets,
        status: "active",
      },
      {
        hasEarlierScene: false,
        currentTargetStation: "read",
        defaultIconIds: { command: "atlas-command" },
      },
    );

    expect(result.stations).toEqual(["command"]);
    expect(result.icon).toBe("atlas-command");
    expect(result.label).toBe(blockLabel("running_command", targets));
  });

  it("enters a new non-main actor through spawn and then think", () => {
    const result = present(
      { actor: "worker-a", scene: "thinking", status: "active" },
      { hasEarlierScene: false, currentTargetStation: null },
    );

    expect(result.stations).toEqual(["spawn", "think"]);
  });

  it("sends a finished non-main actor to exit", () => {
    const result = present(
      { actor: "worker-a", scene: "thinking", status: "done" },
      { hasEarlierScene: false, currentTargetStation: null },
    );

    expect(result.stations).toEqual(["exit"]);
    expect(result.effect).toBe("hop");
  });

  it("sends a failed non-main actor to exit", () => {
    const result = present(
      { actor: "worker-a", scene: "thinking", status: "failed" },
      { hasEarlierScene: true, currentTargetStation: "think" },
    );

    expect(result.stations).toEqual(["exit"]);
    expect(result.effect).toBe("flash-shake");
  });

  it("keeps main on the scene station when the status is terminal", () => {
    const done = present({
      actor: "main",
      scene: "reading_file",
      status: "done",
    });
    const failed = present({
      actor: "main",
      scene: "running_command",
      status: "failed",
    });

    expect(done.stations).toEqual(["read"]);
    expect(done.effect).toBe("hop");
    expect(failed.stations).toEqual(["command"]);
    expect(failed.effect).toBe("flash-shake");
  });

  it("plays fixture-shaped scene-5 as spawn then think, and exit when done", () => {
    const stored: Scene = {
      id: "scene-5",
      actor: "subagent",
      scene: "thinking",
      targets: [],
      startedAt: 1800,
      minDuration: 600,
      status: "done",
      sourceEvents: [
        "call-98b09487-fe17-4967-af6f-dbd559df0747-1\nfc_292ba370-dbf5-464e-a2b3-d89750db8c4b_0",
      ],
    };
    const context = presentationContext({
      hasEarlierScene: false,
      currentTargetStation: null,
    });

    const active = presentScene({ ...stored, status: "active" }, context);
    expect(active.stations).toEqual(["spawn", "think"]);
    expect(active.bubble).toBe(true);

    const terminal = presentScene(stored, context);
    expect(terminal.stations).toEqual(["exit"]);
    expect(terminal.effect).toBe("hop");
    expect(terminal.bubble).toBe(false);
  });

  it("asks for hop when the status is done", () => {
    const result = present({
      actor: "main",
      scene: "running_command",
      status: "done",
    });

    expect(result.effect).toBe("hop");
  });

  it("asks for flash-shake when the status is failed", () => {
    const result = present({
      actor: "main",
      scene: "running_command",
      status: "failed",
    });

    expect(result.effect).toBe("flash-shake");
  });

  it("sets the bubble on an active thinking scene", () => {
    const result = present({
      actor: "main",
      scene: "thinking",
      status: "active",
    });

    expect(result.bubble).toBe(true);
    expect(result.effect).toBeNull();
  });

  it("uses a map icon override for the station", () => {
    const result = present(
      { scene: "reading_file" },
      {
        mapIconOverrides: { read: "theme-read" },
        defaultIconIds: { read: "atlas-read" },
      },
    );

    expect(result.icon).toBe("theme-read");
  });

  it("uses the default atlas id when the map omits the icon", () => {
    const result = present(
      { scene: "editing_file" },
      {
        mapIconOverrides: { read: "theme-read" },
        defaultIconIds: { edit: "atlas-edit" },
      },
    );

    expect(result.icon).toBe("atlas-edit");
  });

  it("keeps a known scene off the ? icon when both icon maps omit it", () => {
    const result = present(
      { scene: "tool_call" },
      { mapIconOverrides: {}, defaultIconIds: {} },
    );

    expect(result.stations).toEqual(["web"]);
    expect(result.icon).toBe("web");
  });

  it("still maps a known scene when the map lists no points", () => {
    const result = present({ scene: "reading_file" }, { pointNames: [] });

    expect(result.stations).toEqual(["read"]);
  });

  it("builds the main label with blockLabel and shows the dialogue", () => {
    const targets = ["a.ts", "b.ts", "c.ts", "d.ts"];
    const result = present({
      actor: "main",
      scene: "reading_file",
      targets,
      status: "active",
    });

    expect(result.label).toBe("4 files");
    expect(result.label).toBe(blockLabel("reading_file", targets));
    expect(result.overlay.dialogueVisible).toBe(true);
    expect(result.overlay.label).toBe(result.label);
    expect(result.overlay.labelHidden).toBe(false);
    expect(result.overlay.name).toBe("main");
  });

  it("exposes a non-main name and a label that starts hidden", () => {
    const targets = ["note"];
    const result = present(
      {
        actor: "worker-a",
        scene: "thinking",
        targets,
        status: "active",
      },
      { hasEarlierScene: true, currentTargetStation: "think" },
    );

    expect(result.overlay.name).toBe("worker-a");
    expect(result.overlay.label).toBe(blockLabel("thinking", targets));
    expect(result.overlay.label).toBe("note");
    expect(result.overlay.labelHidden).toBe(true);
    expect(result.overlay.dialogueVisible).toBe(false);
    expect(result.stations).toEqual(["think"]);
  });
});
