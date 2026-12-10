import type Phaser from "phaser";

import defaultIconsDocument from "../../../../themes/default-icons/icons.json";

import type { CharacterTheme, DirectionMap } from "./parse-theme";
import type {
  CollisionGrid,
  OverflowOffset,
  PixelEffect,
  PixelWorld,
  TilePoint,
} from "./pixel-world";
import { readTiledMap } from "./read-tiled-map";
import { frameRow, motionClip, resolvePlayback } from "./sprite-frame";
import {
  planActorSheets,
  planThemeAssets,
  type ActorSheetPlan,
  type TilesetAssetPlan,
  type ThemeAssetPlan,
} from "./theme-assets";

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
const TILESET_TEXTURE = "map-tileset";
const ACTOR_FALLBACK = "actor-kept";
const GID_MASK = 0x1fffffff;

export type DefaultIconAtlas = {
  readonly ids: Readonly<Record<string, string>>;
  readonly frames: Readonly<Record<string, number>>;
};

export type PhaserWorldOptions = {
  readonly parent?: HTMLElement | string;
  readonly mapDocument: unknown;
  readonly mapBaseUrl: string;
  readonly character: CharacterTheme;
  readonly characterBaseUrl: string;
  readonly collisionLayer: string;
  readonly objectLayer: string;
  readonly walkSpeed: number;
  readonly overflowOffset: OverflowOffset;
  readonly animationNames: readonly string[];
  readonly mapIconOverrides?: Readonly<Record<string, string>>;
};

export type PhaserPreload = {
  readonly tileset: ThemeAssetPlan;
  readonly sheets: readonly ActorSheetPlan[];
};

export type PhaserPreloadInput = {
  readonly mapDocument: unknown;
  readonly mapBaseUrl: string;
  readonly character: CharacterTheme;
  readonly characterBaseUrl: string;
  readonly actorIds: readonly string[];
};

/**
 * Names the tileset and the variant sheets Phaser should load.
 * Does not construct `Phaser.Game`.
 */
export function describePhaserPreload(
  input: PhaserPreloadInput,
): PhaserPreload {
  const tileset = planThemeAssets(input.mapDocument, input.mapBaseUrl);
  const cast = planActorSheets(
    input.character,
    input.actorIds,
    input.characterBaseUrl,
  );
  const used = new Set(cast.map((sheet) => sheet.variant));
  const sheets: ActorSheetPlan[] = [...cast];
  for (const variant of input.character.variants) {
    if (used.has(variant)) {
      continue;
    }
    used.add(variant);
    sheets.push({
      actorId: `variant:${variant}`,
      variant,
      idleUrl: `${input.characterBaseUrl}/${variant}-idle.png`,
      walkUrl: `${input.characterBaseUrl}/${variant}-walk.png`,
      frameWidth: input.character.frameWidth,
      frameHeight: input.character.frameHeight,
    });
  }
  return { tileset, sheets };
}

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
  readonly sprite: Phaser.GameObjects.Sprite;
  readonly icon: Phaser.GameObjects.Sprite;
  readonly label: Phaser.GameObjects.Text;
  readonly bubble: Phaser.GameObjects.Text;
  playing: Motion | null;
  tween: Phaser.Tweens.Tween | null;
};

type ActorModel = {
  readonly id: string;
  tile: TilePoint | null;
  iconId: string | null;
  label: string;
  labelHidden: boolean;
  bubble: boolean;
  effect: PixelEffect | null;
  animation: string;
  moving: boolean;
  row: number | undefined;
  motions: Motion[];
  view: ActorView | null;
};

type SheetClip = "idle" | "walk";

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
  const assetPlan = describePhaserPreload({
    mapDocument: options.mapDocument,
    mapBaseUrl: options.mapBaseUrl,
    character: options.character,
    characterBaseUrl: options.characterBaseUrl,
    actorIds: [],
  });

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
      tile: null,
      iconId: null,
      label: "",
      labelHidden: true,
      bubble: false,
      effect: null,
      animation: "idle",
      moving: false,
      row: undefined,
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
    actor.moving = false;
    applySprite(actor);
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
    actor.moving = motion.path.length > 1;
    const next = motion.path[1];
    if (start !== undefined && next !== undefined) {
      faceActor(actor, next.x - start.x, next.y - start.y);
    }
    applySprite(actor);

    const step = (index: number): void => {
      if (motion.cancelled || actor.view !== view) {
        return;
      }
      const point = motion.path[index];
      if (point === undefined) {
        view.playing = null;
        view.tween = null;
        actor.moving = actor.motions.length > 0;
        applySprite(actor);
        playNext(actor);
        return;
      }
      const previous = motion.path[index - 1];
      if (previous !== undefined) {
        faceActor(actor, point.x - previous.x, point.y - previous.y);
        applySprite(actor);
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
        targets: view.sprite,
        y: map.tileHeight / 2 - map.tileHeight,
        yoyo: true,
        duration: 160,
      });
      return;
    }
    view.sprite.setTint(0xff3355);
    activeScene.tweens.add({
      targets: view.sprite,
      x: 3,
      yoyo: true,
      repeat: 4,
      duration: 40,
      onComplete: () => {
        view.sprite.x = 0;
        view.sprite.clearTint();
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
    container.setDepth(10);
    container.setVisible(actor.tile !== null);
    ensureFallback(activeScene);
    const sprite = activeScene.add.sprite(
      0,
      map.tileHeight / 2,
      ACTOR_FALLBACK,
    );
    sprite.setOrigin(0.5, 1);
    sprite.setInteractive();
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
    container.add([sprite, icon, label, bubble]);
    sprite.on("pointerover", () => {
      if (actor.labelHidden) {
        label.setVisible(true);
      }
    });
    sprite.on("pointerout", () => {
      if (actor.labelHidden) {
        label.setVisible(false);
      }
    });
    actor.view = {
      container,
      sprite,
      icon,
      label,
      bubble,
      playing: null,
      tween: null,
    };
    applyIcon(actor);
    applyLabel(actor);
    applyBubble(actor);
    applySprite(actor);
    placeView(actor);
    applyEffect(actor);
    playNext(actor);
  }

  function textureKey(variant: string, clip: SheetClip): string {
    return `character:${variant}:${clip}`;
  }

  function variantOf(actorId: string): string {
    const sheet = planActorSheets(
      options.character,
      [...actors.keys()],
      options.characterBaseUrl,
    ).find((entry) => entry.actorId === actorId);
    return sheet?.variant ?? "";
  }

  function sheetLoaded(variant: string, clip: SheetClip): boolean {
    if (scene === null || variant.length === 0) {
      return false;
    }
    return scene.textures.exists(textureKey(variant, clip));
  }

  function playbackClip(actor: ActorModel): string {
    const variant = variantOf(actor.id);
    const walkAvailable = sheetLoaded(variant, "walk");
    const idleAvailable = sheetLoaded(variant, "idle");
    const clip = motionClip({
      moving: actor.moving,
      sceneAnimation: actor.animation,
      walkAvailable,
      idleAvailable,
    });
    return resolvePlayback({
      animation: clip,
      walkAvailable,
      idleAvailable,
    }).animation;
  }

  function directionsFor(clip: string): DirectionMap {
    return (
      options.character.animations[clip] ?? options.character.animations.idle
    );
  }

  function faceActor(actor: ActorModel, dx: number, dy: number): void {
    actor.row = frameRow({
      dx,
      dy,
      directions: directionsFor(playbackClip(actor)),
      previousRow: actor.row,
    });
  }

  function ensureFallback(activeScene: Phaser.Scene): void {
    if (activeScene.textures.exists(ACTOR_FALLBACK)) {
      return;
    }
    const canvas = activeScene.textures.createCanvas(ACTOR_FALLBACK, 16, 32);
    canvas?.refresh();
  }

  function applySprite(actor: ActorModel): void {
    const view = actor.view;
    const activeScene = scene;
    if (view === null || activeScene === null) {
      return;
    }
    const variant = variantOf(actor.id);
    const playback = playbackClip(actor);
    const clip: SheetClip = playback === "walk" ? "walk" : "idle";
    const textureName = textureKey(variant, clip);
    if (variant.length === 0 || !activeScene.textures.exists(textureName)) {
      ensureFallback(activeScene);
      view.sprite.anims.stop();
      view.sprite.setTexture(ACTOR_FALLBACK);
      view.sprite.setVisible(true);
      return;
    }
    const texture = activeScene.textures.get(textureName);
    const columns = columnCount(texture, options.character.frameWidth);
    const directions = directionsFor(playback);
    if (actor.row === undefined) {
      actor.row = directions.down;
    }
    const row = actor.row;
    const start = row * columns;
    const end = start + columns - 1;
    if (
      columns < 1 ||
      !texture.has(String(start)) ||
      !texture.has(String(end))
    ) {
      view.sprite.anims.stop();
      view.sprite.setTexture(textureName, 0);
      view.sprite.setVisible(true);
      return;
    }
    const animKey = `${textureName}:${row}`;
    if (!activeScene.anims.exists(animKey)) {
      activeScene.anims.create({
        key: animKey,
        frames: activeScene.anims.generateFrameNumbers(textureName, {
          start,
          end,
        }),
        frameRate: 8,
        repeat: -1,
      });
    }
    view.sprite.setTexture(textureName);
    view.sprite.setVisible(true);
    view.sprite.play(animKey, true);
  }

  function queueSheet(
    loaderScene: Phaser.Scene,
    loaded: Set<string>,
    sheet: ActorSheetPlan,
    clip: SheetClip,
    url: string,
  ): void {
    if (
      sheet.frameWidth <= 0 ||
      sheet.frameHeight <= 0 ||
      sheet.variant.length === 0
    ) {
      return;
    }
    const key = textureKey(sheet.variant, clip);
    if (loaded.has(key)) {
      return;
    }
    loaded.add(key);
    loaderScene.load.spritesheet(key, url, {
      frameWidth: sheet.frameWidth,
      frameHeight: sheet.frameHeight,
    });
  }

  function paintMap(activeScene: Phaser.Scene): void {
    const tileset = assetPlan.tileset;
    if (tileset.kind !== "tileset") {
      return;
    }
    if (!activeScene.textures.exists(TILESET_TEXTURE)) {
      return;
    }
    const texture = activeScene.textures.get(TILESET_TEXTURE);
    const frameCount = sliceTileset(texture, tileset);
    if (frameCount < 1) {
      return;
    }
    const origin = firstGid(options.mapDocument);
    const width = map.collision.width;
    const height = map.collision.height;
    for (const layer of visualLayers(options.mapDocument)) {
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const raw = layer[y * width + x];
          if (typeof raw !== "number" || !Number.isFinite(raw)) {
            continue;
          }
          const gid = raw & GID_MASK;
          if (gid < origin) {
            continue;
          }
          const frame = gid - origin;
          if (frame >= frameCount) {
            continue;
          }
          const image = activeScene.add.image(
            x * map.tileWidth,
            y * map.tileHeight,
            TILESET_TEXTURE,
            frame,
          );
          image.setOrigin(0, 0);
          image.setDepth(0);
        }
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
          if (assetPlan.tileset.kind === "tileset") {
            this.load.image(TILESET_TEXTURE, assetPlan.tileset.url);
          }
          const loaded = new Set<string>();
          for (const sheet of assetPlan.sheets) {
            queueSheet(this, loaded, sheet, "idle", sheet.idleUrl);
            queueSheet(this, loaded, sheet, "walk", sheet.walkUrl);
          }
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
    setAnimation(actorId, animation) {
      if (destroyed) {
        return;
      }
      const actor = ensure(actorId);
      actor.animation = animation;
      applySprite(actor);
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

function sliceTileset(
  texture: Phaser.Textures.Texture,
  tileset: TilesetAssetPlan,
): number {
  if (tileset.columns < 1 || tileset.tileWidth < 1 || tileset.tileHeight < 1) {
    return 0;
  }
  const size = sourceSize(texture.getSourceImage());
  if (size === null) {
    return 0;
  }
  let index = 0;
  for (let row = 0; ; row += 1) {
    const y = tileset.margin + row * (tileset.tileHeight + tileset.spacing);
    if (y + tileset.tileHeight > size.height) {
      break;
    }
    for (let column = 0; column < tileset.columns; column += 1) {
      const x = tileset.margin + column * (tileset.tileWidth + tileset.spacing);
      if (x + tileset.tileWidth > size.width) {
        break;
      }
      texture.add(index, 0, x, y, tileset.tileWidth, tileset.tileHeight);
      index += 1;
    }
  }
  return index;
}

function columnCount(
  texture: Phaser.Textures.Texture,
  frameWidth: number,
): number {
  if (frameWidth <= 0) {
    return 0;
  }
  const size = sourceSize(texture.getSourceImage());
  if (size === null || size.width <= 0) {
    return 0;
  }
  return Math.floor(size.width / frameWidth);
}

function sourceSize(
  source:
    HTMLImageElement | HTMLCanvasElement | Phaser.GameObjects.RenderTexture,
): { width: number; height: number } | null {
  if (
    typeof source.width !== "number" ||
    typeof source.height !== "number" ||
    !Number.isFinite(source.width) ||
    !Number.isFinite(source.height)
  ) {
    return null;
  }
  return { width: source.width, height: source.height };
}

function firstGid(document: unknown): number {
  if (!isRecord(document) || !Array.isArray(document.tilesets)) {
    return 1;
  }
  const first: unknown = document.tilesets[0];
  if (!isRecord(first)) {
    return 1;
  }
  const gid = first.firstgid;
  if (typeof gid === "number" && Number.isInteger(gid) && gid > 0) {
    return gid;
  }
  return 1;
}

function visualLayers(document: unknown): readonly (readonly unknown[])[] {
  if (!isRecord(document) || !Array.isArray(document.layers)) {
    return [];
  }
  const layers: (readonly unknown[])[] = [];
  for (const layer of document.layers) {
    if (!isRecord(layer) || layer.type !== "tilelayer") {
      continue;
    }
    if (layer.visible === false || !Array.isArray(layer.data)) {
      continue;
    }
    layers.push(layer.data);
  }
  return layers;
}
