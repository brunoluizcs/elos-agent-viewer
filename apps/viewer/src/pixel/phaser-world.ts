import type Phaser from "phaser";

import defaultIconsDocument from "../../../../themes/default-icons/icons.json";

import type {
  CollisionGrid,
  OverflowOffset,
  PixelEffect,
  PixelWorld,
  TilePoint,
} from "./pixel-world";
import { readTiledMap } from "./read-tiled-map";

/** Passed to `new Phaser.Game` so pixel textures stay crisp. Tests read this and do not boot WebGL. */
export const phaserGameOptions = {
  pixelArt: true,
} as const;

/** CSS hint paired with `pixelArt`, applied to the canvas when the game boots. */
export const PIXEL_CANVAS_IMAGE_RENDERING = "pixelated";

export const DEFAULT_ICON_IMAGE_URL = "/themes/default-icons/icons.png";
export const DEFAULT_ICON_JSON_URL = "/themes/default-icons/icons.json";
export const DEFAULT_ICON_FRAME_PX = 16;

const ICON_TEXTURE = "default-icons";
const ICON_JSON_CACHE = "default-icons-data";

const ACTOR_COLORS = [
  0x4aa3df, 0x5dbe6a, 0xd64545, 0xe0c15a, 0x3a3a3a,
] as const;

export type DefaultIconAtlas = {
  readonly ids: Readonly<Record<string, string>>;
  readonly frames: Readonly<Record<string, number>>;
};

export type PhaserWorldOptions = {
  readonly parent?: HTMLElement | string;
  readonly mapDocument: unknown;
  readonly collisionLayer: string;
  readonly objectLayer: string;
  readonly walkSpeed: number;
  readonly overflowOffset: OverflowOffset;
  readonly animationNames: readonly string[];
  readonly mapIconOverrides?: Readonly<Record<string, string>>;
};

type PhaserRuntime = {
  readonly AUTO: number;
  readonly Game: new (config: Phaser.Types.Core.GameConfig) => Phaser.Game;
};

type Motion = {
  readonly path: readonly TilePoint[];
  readonly durationMs: number;
  cancelled: boolean;
};

type ActorView = {
  readonly container: Phaser.GameObjects.Container;
  readonly body: Phaser.GameObjects.Rectangle;
  readonly icon: Phaser.GameObjects.Sprite;
  readonly label: Phaser.GameObjects.Text;
  readonly bubble: Phaser.GameObjects.Text;
  playing: Motion | null;
  tween: Phaser.Tweens.Tween | null;
};

type ActorModel = {
  readonly id: string;
  readonly color: number;
  tile: TilePoint | null;
  iconId: string | null;
  label: string;
  labelHidden: boolean;
  bubble: boolean;
  effect: PixelEffect | null;
  motions: Motion[];
  view: ActorView | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Frame ids from `themes/default-icons/icons.json`. Map overrides still win in `presentScene`. */
export function parseDefaultIconAtlas(document: unknown): DefaultIconAtlas {
  if (!isRecord(document)) {
    throw new Error("Default icon atlas must be a JSON object");
  }

  const ids: Record<string, string> = {};
  const frames: Record<string, number> = {};
  for (const [key, value] of Object.entries(document)) {
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
      throw new Error(
        `Default icon "${key}" must be a non-negative integer frame`,
      );
    }
    frames[key] = value;
    if (key !== "?") {
      ids[key] = key;
    }
  }

  return { ids, frames };
}

export const bundledDefaultIcons = parseDefaultIconAtlas(defaultIconsDocument);

function isPhaserRuntime(value: unknown): value is PhaserRuntime {
  if (!isRecord(value)) {
    return false;
  }
  return typeof value.AUTO === "number" && typeof value.Game === "function";
}

async function loadPhaserRuntime(): Promise<PhaserRuntime> {
  const loaded: unknown = await import("phaser");
  if (isPhaserRuntime(loaded)) {
    return loaded;
  }
  if (isRecord(loaded) && isPhaserRuntime(loaded.default)) {
    return loaded.default;
  }
  throw new Error("phaser did not expose Game");
}

function colorFor(actorId: string): number {
  let hash = 0;
  for (let index = 0; index < actorId.length; index += 1) {
    hash = (hash + actorId.charCodeAt(index)) % ACTOR_COLORS.length;
  }
  return ACTOR_COLORS[hash] ?? ACTOR_COLORS[0];
}

function cachedJson(scene: Phaser.Scene, key: string): unknown {
  if (!scene.cache.json.has(key)) {
    return undefined;
  }
  return narrowUnknown(scene.cache.json.get(key));
}

function narrowUnknown(value: unknown): unknown {
  return value;
}

/**
 * Phaser adapter for `PixelWorld`. This is the only module that imports `phaser`.
 * Unit tests use `phaserGameOptions` and `parseDefaultIconAtlas` and do not call this.
 */
export function createPhaserWorld(options: PhaserWorldOptions): PixelWorld {
  const map = readTiledMap(options.mapDocument, {
    collisionLayer: options.collisionLayer,
    objectLayer: options.objectLayer,
  });
  const points = new Map<string, TilePoint>(
    map.points.map((point) => [point.name, point.tile]),
  );
  const pointNames = map.points.map((point) => point.name);
  const actors = new Map<string, ActorModel>();
  let iconAtlas = bundledDefaultIcons;
  let scene: Phaser.Scene | null = null;
  let game: Phaser.Game | null = null;
  let destroyed = false;

  function tilePixel(tile: TilePoint): { x: number; y: number } {
    return {
      x: tile.x * map.tileWidth + map.tileWidth / 2,
      y: tile.y * map.tileHeight + map.tileHeight / 2,
    };
  }

  function ensure(actorId: string): ActorModel {
    const existing = actors.get(actorId);
    if (existing !== undefined) {
      return existing;
    }
    const created: ActorModel = {
      id: actorId,
      color: colorFor(actorId),
      tile: null,
      iconId: null,
      label: "",
      labelHidden: true,
      bubble: false,
      effect: null,
      motions: [],
      view: null,
    };
    actors.set(actorId, created);
    if (scene !== null) {
      attachView(created);
    }
    return created;
  }

  function cancelMotions(actor: ActorModel): void {
    for (const motion of actor.motions) {
      motion.cancelled = true;
    }
    actor.motions = [];
    const view = actor.view;
    if (view?.playing !== null && view?.playing !== undefined) {
      view.playing.cancelled = true;
    }
    view?.tween?.stop();
    if (view !== null) {
      view.playing = null;
      view.tween = null;
    }
  }

  function playNext(actor: ActorModel): void {
    const view = actor.view;
    const activeScene = scene;
    if (view === null || activeScene === null || view.playing !== null) {
      return;
    }
    const motion = actor.motions.shift();
    if (motion === undefined || motion.cancelled) {
      if (actor.motions.length > 0) {
        playNext(actor);
      }
      return;
    }

    view.playing = motion;
    const steps = Math.max(1, motion.path.length - 1);
    const segmentMs = motion.durationMs / steps;
    const start = motion.path[0];
    if (start !== undefined) {
      const pixel = tilePixel(start);
      view.container.setPosition(pixel.x, pixel.y);
      view.container.setVisible(true);
    }

    const step = (index: number): void => {
      if (motion.cancelled || actor.view !== view) {
        return;
      }
      const point = motion.path[index];
      if (point === undefined) {
        view.playing = null;
        view.tween = null;
        playNext(actor);
        return;
      }
      const pixel = tilePixel(point);
      view.tween = activeScene.tweens.add({
        targets: view.container,
        x: pixel.x,
        y: pixel.y,
        duration: segmentMs,
        onComplete: () => {
          step(index + 1);
        },
      });
    };
    step(1);
  }

  function applyIcon(actor: ActorModel): void {
    const view = actor.view;
    if (view === null) {
      return;
    }
    const iconId = actor.iconId;
    const frame = iconId === null ? undefined : iconAtlas.frames[iconId];
    if (
      frame === undefined ||
      scene === null ||
      !scene.textures.exists(ICON_TEXTURE)
    ) {
      view.icon.setVisible(false);
      return;
    }
    view.icon.setTexture(ICON_TEXTURE, frame);
    view.icon.setVisible(true);
  }

  function applyLabel(actor: ActorModel): void {
    const view = actor.view;
    if (view === null) {
      return;
    }
    view.label.setText(actor.label);
    view.label.setVisible(!actor.labelHidden);
  }

  function applyBubble(actor: ActorModel): void {
    const view = actor.view;
    if (view === null) {
      return;
    }
    view.bubble.setVisible(actor.bubble);
  }

  function applyEffect(actor: ActorModel): void {
    const view = actor.view;
    const activeScene = scene;
    if (view === null || activeScene === null || actor.effect === null) {
      return;
    }
    if (actor.effect === "hop") {
      activeScene.tweens.add({
        targets: view.body,
        y: -map.tileHeight,
        yoyo: true,
        duration: 160,
      });
      return;
    }
    view.body.setFillStyle(0xff3355);
    activeScene.tweens.add({
      targets: view.body,
      x: 3,
      yoyo: true,
      repeat: 4,
      duration: 40,
      onComplete: () => {
        view.body.x = 0;
        view.body.setFillStyle(actor.color);
      },
    });
  }

  function placeView(actor: ActorModel): void {
    const view = actor.view;
    const tile = actor.tile;
    if (view === null || tile === null) {
      return;
    }
    const pixel = tilePixel(tile);
    view.container.setPosition(pixel.x, pixel.y);
    view.container.setVisible(true);
  }

  function attachView(actor: ActorModel): void {
    const activeScene = scene;
    if (activeScene === null || actor.view !== null) {
      return;
    }
    const container = activeScene.add.container(0, 0);
    container.setVisible(actor.tile !== null);
    const body = activeScene.add.rectangle(
      0,
      -map.tileHeight / 2,
      map.tileWidth,
      map.tileHeight * 2,
      actor.color,
    );
    body.setInteractive();
    const icon = activeScene.add.sprite(
      0,
      -map.tileHeight * 2,
      ICON_TEXTURE,
      0,
    );
    icon.setVisible(false);
    const label = activeScene.add.text(map.tileWidth, -map.tileHeight * 2, "", {
      fontSize: "8px",
      color: "#f4f0e6",
    });
    const bubble = activeScene.add.text(
      map.tileWidth,
      -map.tileHeight * 3,
      "...",
      {
        fontSize: "8px",
        color: "#f4f0e6",
      },
    );
    bubble.setVisible(false);
    container.add([body, icon, label, bubble]);
    body.on("pointerover", () => {
      if (actor.labelHidden) {
        label.setVisible(true);
      }
    });
    body.on("pointerout", () => {
      if (actor.labelHidden) {
        label.setVisible(false);
      }
    });
    actor.view = {
      container,
      body,
      icon,
      label,
      bubble,
      playing: null,
      tween: null,
    };
    applyIcon(actor);
    applyLabel(actor);
    applyBubble(actor);
    placeView(actor);
    applyEffect(actor);
    playNext(actor);
  }

  function paintMap(activeScene: Phaser.Scene): void {
    const graphics = activeScene.add.graphics();
    graphics.setDepth(0);
    for (let y = 0; y < map.collision.height; y += 1) {
      const row = map.collision.blocked[y];
      if (row === undefined) {
        continue;
      }
      for (let x = 0; x < map.collision.width; x += 1) {
        graphics.fillStyle(row[x] === true ? 0x2c3330 : 0xc6d4a8, 1);
        graphics.fillRect(
          x * map.tileWidth,
          y * map.tileHeight,
          map.tileWidth,
          map.tileHeight,
        );
      }
    }
  }

  function ready(activeScene: Phaser.Scene): void {
    if (destroyed) {
      return;
    }
    scene = activeScene;
    const canvas = activeScene.game.canvas;
    canvas.style.imageRendering = PIXEL_CANVAS_IMAGE_RENDERING;
    const parent = canvas.parentElement;
    if (parent !== null) {
      parent.style.imageRendering = PIXEL_CANVAS_IMAGE_RENDERING;
    }
    const fresh = cachedJson(activeScene, ICON_JSON_CACHE);
    if (fresh !== undefined) {
      try {
        iconAtlas = parseDefaultIconAtlas(fresh);
      } catch {
        iconAtlas = bundledDefaultIcons;
      }
    }
    paintMap(activeScene);
    for (const actor of actors.values()) {
      attachView(actor);
    }
  }

  function mount(runtime: PhaserRuntime): void {
    if (destroyed) {
      return;
    }
    const config: Phaser.Types.Core.GameConfig = {
      type: runtime.AUTO,
      width: map.collision.width * map.tileWidth,
      height: map.collision.height * map.tileHeight,
      parent: options.parent,
      banner: false,
      audio: { noAudio: true },
      ...phaserGameOptions,
      scene: {
        preload(this: Phaser.Scene) {
          this.load.spritesheet(ICON_TEXTURE, DEFAULT_ICON_IMAGE_URL, {
            frameWidth: DEFAULT_ICON_FRAME_PX,
            frameHeight: DEFAULT_ICON_FRAME_PX,
          });
          this.load.json(ICON_JSON_CACHE, DEFAULT_ICON_JSON_URL);
        },
        create(this: Phaser.Scene) {
          ready(this);
        },
      },
    };
    game = new runtime.Game(config);
  }

  void loadPhaserRuntime().then((runtime) => {
    mount(runtime);
  });

  const collision: CollisionGrid = map.collision;
  const mapIconOverrides = options.mapIconOverrides ?? {};

  return {
    placeActor(actorId, tile) {
      if (destroyed) {
        return;
      }
      const actor = ensure(actorId);
      cancelMotions(actor);
      actor.tile = tile;
      placeView(actor);
    },
    moveActor(actorId, path, durationMs, chain = false) {
      if (destroyed) {
        return;
      }
      const actor = ensure(actorId);
      const end = path[path.length - 1];
      if (end !== undefined) {
        actor.tile = end;
      }
      if (!chain) {
        cancelMotions(actor);
      }
      actor.motions.push({ path, durationMs, cancelled: false });
      playNext(actor);
    },
    setIcon(actorId, iconId) {
      if (destroyed) {
        return;
      }
      const actor = ensure(actorId);
      actor.iconId = iconId;
      applyIcon(actor);
    },
    setLabel(actorId, label, hidden) {
      if (destroyed) {
        return;
      }
      const actor = ensure(actorId);
      actor.label = label;
      actor.labelHidden = hidden;
      applyLabel(actor);
    },
    setBubble(actorId, visible) {
      if (destroyed) {
        return;
      }
      const actor = ensure(actorId);
      actor.bubble = visible;
      applyBubble(actor);
    },
    setEffect(actorId, effect) {
      if (destroyed) {
        return;
      }
      const actor = ensure(actorId);
      actor.effect = effect;
      applyEffect(actor);
    },
    destroy() {
      destroyed = true;
      for (const actor of actors.values()) {
        cancelMotions(actor);
      }
      actors.clear();
      game?.destroy(true);
      game = null;
      scene = null;
    },
    pointNames,
    walkSpeed: options.walkSpeed,
    animationNames: options.animationNames,
    mapIconOverrides,
    get defaultIconIds() {
      return iconAtlas.ids;
    },
    overflowOffset: options.overflowOffset,
    collision,
    tileOf(name) {
      const tile = points.get(name);
      if (tile === undefined) {
        return null;
      }
      return { x: tile.x, y: tile.y };
    },
    actorTile(actorId) {
      const tile = actors.get(actorId)?.tile ?? null;
      if (tile === null) {
        return null;
      }
      return { x: tile.x, y: tile.y };
    },
  };
}
