import type { Scene, SceneStatus } from "@agent-viewer/renderer-port";

import { blockLabel } from "../timeline/layout";

const SCENE_STATIONS: Readonly<Record<string, string>> = {
  reading_file: "read",
  editing_file: "edit",
  running_command: "command",
  thinking: "think",
  tool_call: "web",
};

const MAIN_ACTOR = "main";

export type SceneEffect = "hop" | "flash-shake";

export type SceneOverlay = {
  readonly name: string;
  readonly label: string;
  /** True when the label starts hidden (every actor except main). */
  readonly labelHidden: boolean;
  /** True when the main dialogue box is visible without hover. */
  readonly dialogueVisible: boolean;
};

/** Theme facts the renderer passes in. This function does not read files. */
export type PresentSceneContext = {
  /** Named points on the current map. Station ids are returned either way. */
  readonly pointNames: readonly string[];
  /** Animation names declared by the character theme. */
  readonly animationNames: readonly string[];
  /** Map theme icon ids keyed by station id. These win over the default atlas. */
  readonly mapIconOverrides: Readonly<Record<string, string>>;
  /**
   * Default atlas ids keyed by station id
   * (`read`, `edit`, `command`, `think`, `web`).
   */
  readonly defaultIconIds: Readonly<Record<string, string>>;
  /** False when this actor has no earlier scene in the playback. */
  readonly hasEarlierScene: boolean;
  /**
   * Station the actor is already walking toward, or null when it has no
   * target yet. A new scene replaces that target in the same call.
   */
  readonly currentTargetStation: string | null;
};

export type ScenePresentation = {
  /** Stations to visit, in order. */
  readonly stations: readonly string[];
  readonly animation: string;
  /** True when the character theme does not list `idle` and that name is used anyway. */
  readonly animationFallback: boolean;
  readonly icon: string;
  readonly label: string;
  readonly effect: SceneEffect | null;
  readonly bubble: boolean;
  readonly overlay: SceneOverlay;
};

function stationForScene(scene: string): string | null {
  return SCENE_STATIONS[scene] ?? null;
}

function movementStations(
  scene: Scene,
  ctx: PresentSceneContext,
): readonly string[] {
  const mapped = stationForScene(scene.scene);
  const nonMain = scene.actor !== MAIN_ACTOR;
  const terminal = scene.status === "done" || scene.status === "failed";

  if (nonMain && terminal) {
    return ["exit"];
  }

  const firstAppearance =
    nonMain && !ctx.hasEarlierScene && scene.status === "active";

  if (firstAppearance && ctx.currentTargetStation === null) {
    return ["spawn", "think"];
  }

  if (mapped !== null) {
    return [mapped];
  }

  return [];
}

function animationFor(
  sceneName: string,
  knownScene: boolean,
  animationNames: readonly string[],
): { readonly animation: string; readonly animationFallback: boolean } {
  if (knownScene && animationNames.includes(sceneName)) {
    return { animation: sceneName, animationFallback: false };
  }

  return {
    animation: "idle",
    animationFallback: !animationNames.includes("idle"),
  };
}

function iconFor(
  station: string | null,
  mapIconOverrides: Readonly<Record<string, string>>,
  defaultIconIds: Readonly<Record<string, string>>,
): string {
  if (station === null) {
    return "?";
  }

  const override = mapIconOverrides[station];
  if (override !== undefined) {
    return override;
  }

  const defaultId = defaultIconIds[station];
  if (defaultId !== undefined) {
    return defaultId;
  }

  return station;
}

function effectFor(status: SceneStatus): SceneEffect | null {
  if (status === "done") {
    return "hop";
  }
  if (status === "failed") {
    return "flash-shake";
  }
  return null;
}

function overlayFor(actor: string, label: string): SceneOverlay {
  const dialogueVisible = actor === MAIN_ACTOR;
  return {
    name: actor,
    label,
    labelHidden: !dialogueVisible,
    dialogueVisible,
  };
}

/** Map one scene snapshot to the station, icon, label, and effect the pixel renderer draws. */
export function presentScene(
  scene: Scene,
  ctx: PresentSceneContext,
): ScenePresentation {
  const station = stationForScene(scene.scene);
  const label = blockLabel(scene.scene, scene.targets);
  const animation = animationFor(
    scene.scene,
    station !== null,
    ctx.animationNames,
  );

  return {
    stations: movementStations(scene, ctx),
    animation: animation.animation,
    animationFallback: animation.animationFallback,
    icon: iconFor(station, ctx.mapIconOverrides, ctx.defaultIconIds),
    label,
    effect: effectFor(scene.status),
    bubble: scene.scene === "thinking" && scene.status === "active",
    overlay: overlayFor(scene.actor, label),
  };
}
