import type { CharacterTheme } from "./parse-theme";
import { variantIndex } from "./variant-index";

export type TilesetAssetPlan = {
  readonly kind: "tileset";
  readonly url: string;
  readonly tileWidth: number;
  readonly tileHeight: number;
  readonly margin: number;
  readonly spacing: number;
  readonly columns: number;
};

export type ThemeAssetPlan = TilesetAssetPlan | { readonly kind: "none" };

const NO_TILESET: ThemeAssetPlan = { kind: "none" };

/**
 * Names the first tileset image next to the map.
 * Callers pass `mapBaseUrl` with no trailing slash.
 * A missing image, or a path instead of a filename, paints nothing.
 */
export function planThemeAssets(
  document: unknown,
  mapBaseUrl: string,
): ThemeAssetPlan {
  const tileset = firstTileset(document);
  if (tileset === undefined) {
    return NO_TILESET;
  }
  const image = tileset.image;
  if (!isSingleFilename(image)) {
    return NO_TILESET;
  }
  return {
    kind: "tileset",
    url: `${mapBaseUrl}/${image}`,
    tileWidth: finiteNumber(tileset.tilewidth),
    tileHeight: finiteNumber(tileset.tileheight),
    margin: finiteNumber(tileset.margin),
    spacing: finiteNumber(tileset.spacing),
    columns: columnsOf(tileset),
  };
}

/** `main` is index 0 when present. Every other id stays in first-seen order. */
export function castOrder(actorIds: readonly string[]): readonly string[] {
  const ordered: string[] = [];
  const seen = new Set<string>();
  const push = (actorId: string): void => {
    if (seen.has(actorId)) {
      return;
    }
    seen.add(actorId);
    ordered.push(actorId);
  };
  if (actorIds.includes("main")) {
    push("main");
  }
  for (const actorId of actorIds) {
    push(actorId);
  }
  return ordered;
}

export type ActorSheetPlan = {
  readonly actorId: string;
  readonly variant: string;
  readonly idleUrl: string;
  readonly walkUrl: string;
  readonly frameWidth: number;
  readonly frameHeight: number;
};

/** Idle and walk sheets for each actor. The variant comes from `variantIndex`. */
export function planActorSheets(
  character: CharacterTheme,
  actorIds: readonly string[],
  characterBaseUrl: string,
): readonly ActorSheetPlan[] {
  const ordered = castOrder(actorIds);
  const variantCount = character.variants.length;
  return ordered.map((actorId) => {
    const index = variantIndex(actorId, ordered, variantCount);
    const variant = character.variants[index] ?? "";
    return {
      actorId,
      variant,
      idleUrl: `${characterBaseUrl}/${variant}-idle.png`,
      walkUrl: `${characterBaseUrl}/${variant}-walk.png`,
      frameWidth: character.frameWidth,
      frameHeight: character.frameHeight,
    };
  });
}

function firstTileset(document: unknown): Record<string, unknown> | undefined {
  if (!isRecord(document) || !Array.isArray(document.tilesets)) {
    return undefined;
  }
  const first: unknown = document.tilesets[0];
  if (!isRecord(first)) {
    return undefined;
  }
  return first;
}

function isSingleFilename(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    !value.includes("/") &&
    !value.includes("..")
  );
}

function finiteNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  return 0;
}

function columnsOf(tileset: Record<string, unknown>): number {
  const columns = tileset.columns;
  if (isPositiveInteger(columns)) {
    return columns;
  }
  if (columns !== undefined) {
    return 0;
  }
  const imageWidth = tileset.imagewidth;
  const tileWidth = tileset.tilewidth;
  if (isPositiveNumber(imageWidth) && isPositiveNumber(tileWidth)) {
    return Math.floor(imageWidth / tileWidth);
  }
  return 0;
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function isPositiveNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
