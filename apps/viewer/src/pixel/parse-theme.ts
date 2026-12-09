/** Built-in map used when a theme document is invalid. */
export const DEFAULT_MAP_ID = "escritorio";

/** Built-in character used when a theme document is invalid. */
export const DEFAULT_CHARACTER_ID = "ninja";

export type OverflowOffset = {
  readonly x: number;
  readonly y: number;
};

export type DirectionMap = {
  readonly up: number;
  readonly down: number;
  readonly left: number;
  readonly right: number;
};

export type CharacterAnimations = {
  readonly [name: string]: DirectionMap;
  readonly idle: DirectionMap;
  readonly walk: DirectionMap;
};

export type MapTheme = {
  readonly id: string;
  readonly type: "map";
  readonly tileSize: number;
  readonly scale: number;
  readonly walkSpeed: number;
  readonly overflowOffset: OverflowOffset;
  readonly collisionLayer: string;
  readonly objectLayer: string;
  readonly tiledFile: string;
  readonly icons?: Readonly<Record<string, string>>;
};

export type CharacterTheme = {
  readonly id: string;
  readonly type: "character";
  readonly frameWidth: number;
  readonly frameHeight: number;
  readonly animations: CharacterAnimations;
  readonly variants: readonly string[];
};

export type Theme = MapTheme | CharacterTheme;

export type ThemeFallback = {
  readonly map: typeof DEFAULT_MAP_ID;
  readonly character: typeof DEFAULT_CHARACTER_ID;
};

export type ThemeParseSuccess = {
  readonly ok: true;
  readonly theme: Theme;
};

export type ThemeParseFailure = {
  readonly ok: false;
  readonly warning: string;
  readonly fallback: ThemeFallback;
};

export type ThemeParseResult = ThemeParseSuccess | ThemeParseFailure;

const MAP_KEYS = [
  "id",
  "type",
  "tileSize",
  "scale",
  "walkSpeed",
  "overflowOffset",
  "collisionLayer",
  "objectLayer",
  "tiledFile",
  "icons",
] as const;

const CHARACTER_KEYS = [
  "id",
  "type",
  "frameWidth",
  "frameHeight",
  "animations",
  "variants",
] as const;

const DIRECTION_KEYS = ["up", "down", "left", "right"] as const;

export function parseTheme(document: unknown): ThemeParseResult {
  if (!isRecord(document)) {
    return reject("expected an object");
  }
  if (document.type === "map") {
    return parseMap(document);
  }
  if (document.type === "character") {
    return parseCharacter(document);
  }
  if (document.type === undefined) {
    return reject("missing type");
  }
  return reject("type must be map or character");
}

function accept(theme: Theme): ThemeParseSuccess {
  return { ok: true, theme };
}

function reject(reason: string): ThemeParseFailure {
  return {
    ok: false,
    warning:
      `Invalid theme document (${reason}). ` +
      `Loading map ${DEFAULT_MAP_ID} and character ${DEFAULT_CHARACTER_ID}.`,
    fallback: {
      map: DEFAULT_MAP_ID,
      character: DEFAULT_CHARACTER_ID,
    },
  };
}

function parseMap(record: Record<string, unknown>): ThemeParseResult {
  const extra = unexpectedKey(record, MAP_KEYS);
  if (extra !== undefined) {
    return reject(`unexpected property "${extra}"`);
  }

  const id = themeId(record.id);
  if (id === undefined) {
    return reject("id must be a non-empty string without a path separator");
  }

  const tileSize = record.tileSize;
  if (!isPositiveInteger(tileSize)) {
    return reject("tileSize must be an integer >= 1");
  }

  const scale = record.scale;
  if (!isPositiveInteger(scale)) {
    return reject("scale must be an integer >= 1");
  }

  const walkSpeed = record.walkSpeed;
  if (!isPositiveFinite(walkSpeed)) {
    return reject("walkSpeed must be a finite number > 0");
  }

  const overflowOffset = parseOverflow(record.overflowOffset);
  if (typeof overflowOffset === "string") {
    return reject(overflowOffset);
  }

  const collisionLayer = nonEmptyString(record.collisionLayer);
  if (collisionLayer === undefined) {
    return reject("collisionLayer must be a non-empty string");
  }

  const objectLayer = nonEmptyString(record.objectLayer);
  if (objectLayer === undefined) {
    return reject("objectLayer must be a non-empty string");
  }

  const tiledFile = tiledFileName(record.tiledFile);
  if (tiledFile === undefined) {
    return reject("tiledFile must be a .tmj file name");
  }

  const theme: MapTheme = {
    id,
    type: "map",
    tileSize,
    scale,
    walkSpeed,
    overflowOffset,
    collisionLayer,
    objectLayer,
    tiledFile,
  };

  if (record.icons === undefined) {
    return accept(theme);
  }

  const icons = parseIcons(record.icons);
  if (typeof icons === "string") {
    return reject(icons);
  }
  return accept({ ...theme, icons });
}

function parseCharacter(record: Record<string, unknown>): ThemeParseResult {
  const extra = unexpectedKey(record, CHARACTER_KEYS);
  if (extra !== undefined) {
    return reject(`unexpected property "${extra}"`);
  }

  const id = themeId(record.id);
  if (id === undefined) {
    return reject("id must be a non-empty string without a path separator");
  }

  const frameWidth = record.frameWidth;
  if (!isPositiveInteger(frameWidth)) {
    return reject("frameWidth must be an integer >= 1");
  }

  const frameHeight = record.frameHeight;
  if (!isPositiveInteger(frameHeight)) {
    return reject("frameHeight must be an integer >= 1");
  }

  const animations = parseAnimations(record.animations);
  if (typeof animations === "string") {
    return reject(animations);
  }

  const variants = parseVariants(record.variants);
  if (typeof variants === "string") {
    return reject(variants);
  }

  return accept({
    id,
    type: "character",
    frameWidth,
    frameHeight,
    animations,
    variants,
  });
}

function parseOverflow(value: unknown): OverflowOffset | string {
  if (!isRecord(value)) {
    return "overflowOffset must be an object";
  }
  const extra = unexpectedKey(value, ["x", "y"]);
  if (extra !== undefined) {
    return `overflowOffset has unexpected property "${extra}"`;
  }
  const x = value.x;
  const y = value.y;
  if (!isFiniteNumber(x) || !isFiniteNumber(y)) {
    return "overflowOffset.x and overflowOffset.y must be finite numbers";
  }
  return { x, y };
}

function parseIcons(value: unknown): Readonly<Record<string, string>> | string {
  if (!isRecord(value)) {
    return "icons must be an object";
  }
  const icons: Record<string, string> = {};
  for (const [key, icon] of Object.entries(value)) {
    if (key.length === 0) {
      return "icons keys must be non-empty strings";
    }
    if (!isNonEmptyString(icon)) {
      return `icons.${key} must be a non-empty string`;
    }
    icons[key] = icon;
  }
  return icons;
}

function parseAnimations(value: unknown): CharacterAnimations | string {
  if (!isRecord(value)) {
    return "animations must be an object";
  }
  const maps: Record<string, DirectionMap> = {};
  for (const [name, raw] of Object.entries(value)) {
    if (name.length === 0) {
      return "animation names must be non-empty strings";
    }
    const parsed = parseDirectionMap(raw, `animations.${name}`);
    if (typeof parsed === "string") {
      return parsed;
    }
    maps[name] = parsed;
  }
  if (!Object.hasOwn(maps, "idle")) {
    return "animations.idle is required";
  }
  if (!Object.hasOwn(maps, "walk")) {
    return "animations.walk is required";
  }
  return { ...maps, idle: maps.idle, walk: maps.walk };
}

function parseDirectionMap(
  value: unknown,
  label: string,
): DirectionMap | string {
  if (!isRecord(value)) {
    return `${label} must be an object`;
  }
  const extra = unexpectedKey(value, DIRECTION_KEYS);
  if (extra !== undefined) {
    return `${label} has unexpected property "${extra}"`;
  }
  const up = value.up;
  const down = value.down;
  const left = value.left;
  const right = value.right;
  if (
    !isNonNegativeInteger(up) ||
    !isNonNegativeInteger(down) ||
    !isNonNegativeInteger(left) ||
    !isNonNegativeInteger(right)
  ) {
    return `${label} needs integer rows for up, down, left, and right`;
  }
  return { up, down, left, right };
}

function parseVariants(value: unknown): readonly string[] | string {
  if (!Array.isArray(value)) {
    return "variants must be an array";
  }
  const variants: string[] = [];
  for (const entry of value) {
    if (!isNonEmptyString(entry)) {
      return "variants must be an array of non-empty strings";
    }
    variants.push(entry);
  }
  return variants;
}

function unexpectedKey(
  record: Record<string, unknown>,
  allowed: readonly string[],
): string | undefined {
  for (const key of Object.keys(record)) {
    if (!allowed.includes(key)) {
      return key;
    }
  }
  return undefined;
}

function themeId(value: unknown): string | undefined {
  if (!isNonEmptyString(value) || value.includes("/") || value.includes("\\")) {
    return undefined;
  }
  return value;
}

function tiledFileName(value: unknown): string | undefined {
  if (
    !isNonEmptyString(value) ||
    value.length <= ".tmj".length ||
    !value.endsWith(".tmj") ||
    value.includes("/") ||
    value.includes("\\")
  ) {
    return undefined;
  }
  return value;
}

function nonEmptyString(value: unknown): string | undefined {
  if (!isNonEmptyString(value)) {
    return undefined;
  }
  return value;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isPositiveFinite(value: unknown): value is number {
  return isFiniteNumber(value) && value > 0;
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1;
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}
