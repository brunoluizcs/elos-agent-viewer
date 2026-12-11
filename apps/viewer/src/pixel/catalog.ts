import {
  DEFAULT_CHARACTER_ID,
  DEFAULT_MAP_ID,
  parseTheme,
  type CharacterTheme,
  type MapTheme,
} from "./parse-theme";
import { parseView, type ViewMode } from "./view-mode";

export const BUILTIN_INDEX_URL = "/themes/index.json";
export const LOCAL_INDEX_URL = "/themes/local/index.json";

const BUILTIN_INDEX_WARNING =
  `Theme index is missing or invalid. ` +
  `Loading map ${DEFAULT_MAP_ID} and character ${DEFAULT_CHARACTER_ID}.`;

const LOCAL_INDEX_WARNING =
  `Local theme index is invalid. ` +
  `Loading map ${DEFAULT_MAP_ID} and character ${DEFAULT_CHARACTER_ID}.`;

export type ThemeChoice = {
  readonly view: ViewMode;
  readonly mapId: string;
  readonly characterId: string;
};

export type ThemeQuery = {
  readonly view: ViewMode;
  readonly mapId: string | null;
  readonly characterId: string | null;
};

export type ThemeCatalogRequest = {
  readonly mapId: string | null;
  readonly characterId: string | null;
};

export type ThemeSelection = {
  readonly mapId: string;
  readonly characterId: string;
};

export type LoadedCatalog = {
  readonly maps: readonly string[];
  readonly characters: readonly string[];
  readonly selection: ThemeSelection;
  readonly map: MapTheme | null;
  readonly character: CharacterTheme | null;
  readonly mapBaseUrl: string | null;
  readonly characterBaseUrl: string | null;
  readonly warnings: readonly string[];
};

export type ThemeResponse = {
  readonly ok: boolean;
  json(): Promise<unknown>;
};

export type ThemeFetch = (url: string) => Promise<ThemeResponse>;

type ThemeIndex = {
  readonly maps: readonly string[];
  readonly characters: readonly string[];
};

type ThemeSource = "builtin" | "local";

type IndexedTheme = {
  readonly id: string;
  readonly source: ThemeSource;
};

type IndexRead =
  | { readonly kind: "ok"; readonly index: ThemeIndex }
  | { readonly kind: "missing" }
  | { readonly kind: "invalid" };

type LoadedTheme = {
  readonly theme: MapTheme | CharacterTheme | null;
  readonly warning: string | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function pushWarning(warnings: string[], warning: string): void {
  if (!warnings.includes(warning)) {
    warnings.push(warning);
  }
}

/** Reads `view`, `map`, and `char`. A missing or unknown view is pixel. */
export function readThemeQuery(search: string): ThemeQuery {
  const params = new URLSearchParams(stripQuestion(search));
  return {
    view: parseView(params.get("view")),
    mapId: textParam(params.get("map")),
    characterId: textParam(params.get("char")),
  };
}

/** Writes `view`, `map`, and `char`, keeping any other search params. */
export function writeThemeQuery(search: string, choice: ThemeChoice): string {
  const params = new URLSearchParams(stripQuestion(search));
  params.set("view", choice.view);
  params.set("map", choice.mapId);
  params.set("char", choice.characterId);
  return `?${params.toString()}`;
}

export function applyThemeQuery(choice: ThemeChoice): void {
  const search = writeThemeQuery(window.location.search, choice);
  const next = `${window.location.pathname}${search}${window.location.hash}`;
  window.history.replaceState(null, "", next);
}

function stripQuestion(search: string): string {
  return search.startsWith("?") ? search.slice(1) : search;
}

function textParam(value: string | null): string | null {
  if (value === null || value.length === 0) {
    return null;
  }
  return value;
}

function defaultFetch(url: string): Promise<ThemeResponse> {
  return fetch(url).then((response) => ({
    ok: response.ok,
    json: () => response.json(),
  }));
}

/**
 * Loads the built-in and local theme indexes, then the chosen theme documents.
 * A bad built-in index, or an invalid local index, warns and uses escritorio + ninja.
 * A missing local index is an empty list. An unknown id falls back on that axis only.
 */
export async function loadCatalog(
  requested: ThemeCatalogRequest,
  fetchImpl: ThemeFetch = defaultFetch,
): Promise<LoadedCatalog> {
  const warnings: string[] = [];
  const builtin = await readIndex(BUILTIN_INDEX_URL, fetchImpl);
  const local = await readIndex(LOCAL_INDEX_URL, fetchImpl);
  const forcedPair = builtin.kind !== "ok" || local.kind === "invalid";

  if (builtin.kind !== "ok") {
    pushWarning(warnings, BUILTIN_INDEX_WARNING);
  } else if (local.kind === "invalid") {
    pushWarning(warnings, LOCAL_INDEX_WARNING);
  }

  const maps = forcedPair
    ? [{ id: DEFAULT_MAP_ID, source: "builtin" as const }]
    : mergeAxis(
        builtin.kind === "ok" ? builtin.index.maps : [],
        local.kind === "ok" ? local.index.maps : [],
      );
  const characters = forcedPair
    ? [{ id: DEFAULT_CHARACTER_ID, source: "builtin" as const }]
    : mergeAxis(
        builtin.kind === "ok" ? builtin.index.characters : [],
        local.kind === "ok" ? local.index.characters : [],
      );

  const mapId = forcedPair
    ? DEFAULT_MAP_ID
    : resolveAxis(requested.mapId, maps, DEFAULT_MAP_ID, "Map", warnings);
  const characterId = forcedPair
    ? DEFAULT_CHARACTER_ID
    : resolveAxis(
        requested.characterId,
        characters,
        DEFAULT_CHARACTER_ID,
        "Character",
        warnings,
      );

  const mapRef = refFor(mapId, maps);
  const characterRef = refFor(characterId, characters);
  const themes = await loadThemePair(mapRef, characterRef, fetchImpl, warnings);
  const selection = themes.selection;

  for (const warning of warnings) {
    console.warn(warning);
  }

  return {
    maps: maps.map((item) => item.id),
    characters: characters.map((item) => item.id),
    selection,
    map: themes.map,
    character: themes.character,
    mapBaseUrl: themes.map === null ? null : baseUrl(themes.mapRef),
    characterBaseUrl:
      themes.character === null ? null : baseUrl(themes.characterRef),
    warnings,
  };
}

async function readIndex(
  url: string,
  fetchImpl: ThemeFetch,
): Promise<IndexRead> {
  let response: ThemeResponse;
  try {
    response = await fetchImpl(url);
  } catch {
    return { kind: "missing" };
  }
  if (!response.ok) {
    return { kind: "missing" };
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { kind: "invalid" };
  }
  const index = parseIndex(body);
  if (index === null) {
    return { kind: "invalid" };
  }
  return { kind: "ok", index };
}

function parseIndex(document: unknown): ThemeIndex | null {
  if (!isRecord(document)) {
    return null;
  }
  const maps = stringList(document.maps);
  const characters = stringList(document.characters);
  if (maps === null || characters === null) {
    return null;
  }
  return { maps, characters };
}

function stringList(value: unknown): readonly string[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const ids: string[] = [];
  for (const item of value) {
    if (typeof item !== "string" || !isThemeId(item)) {
      return null;
    }
    ids.push(item);
  }
  return ids;
}

function isThemeId(value: string): boolean {
  return (
    value.length > 0 &&
    !value.includes("/") &&
    !value.includes("\\") &&
    !value.includes("..")
  );
}

function mergeAxis(
  builtin: readonly string[],
  local: readonly string[],
): IndexedTheme[] {
  const merged: IndexedTheme[] = [];
  const seen = new Set<string>();
  for (const id of builtin) {
    if (seen.has(id)) {
      continue;
    }
    seen.add(id);
    merged.push({ id, source: "builtin" });
  }
  for (const id of local) {
    const existing = merged.findIndex((item) => item.id === id);
    if (existing >= 0) {
      merged[existing] = { id, source: "local" };
      continue;
    }
    if (seen.has(id)) {
      continue;
    }
    seen.add(id);
    merged.push({ id, source: "local" });
  }
  return merged;
}

function resolveAxis(
  requested: string | null,
  available: readonly IndexedTheme[],
  fallback: string,
  label: "Map" | "Character",
  warnings: string[],
): string {
  if (requested !== null && available.some((item) => item.id === requested)) {
    return requested;
  }
  if (requested !== null) {
    pushWarning(
      warnings,
      `${label} "${requested}" is not in the theme index. Using ${fallback}.`,
    );
  }
  return fallback;
}

function refFor(id: string, available: readonly IndexedTheme[]): IndexedTheme {
  const found = available.find((item) => item.id === id);
  if (found !== undefined) {
    return found;
  }
  return { id, source: "builtin" };
}

function baseUrl(ref: IndexedTheme): string {
  const id = encodeURIComponent(ref.id);
  if (ref.source === "local") {
    return `/themes/local/${id}`;
  }
  return `/themes/${id}`;
}

function themeUrl(ref: IndexedTheme): string {
  return `${baseUrl(ref)}/theme.json`;
}

async function loadThemePair(
  mapRef: IndexedTheme,
  characterRef: IndexedTheme,
  fetchImpl: ThemeFetch,
  warnings: string[],
): Promise<{
  readonly map: MapTheme | null;
  readonly character: CharacterTheme | null;
  readonly mapRef: IndexedTheme;
  readonly characterRef: IndexedTheme;
  readonly selection: { readonly mapId: string; readonly characterId: string };
}> {
  const first = await loadBoth(mapRef, characterRef, fetchImpl);
  if (first.map !== null && first.character !== null) {
    return {
      map: first.map,
      character: first.character,
      mapRef,
      characterRef,
      selection: { mapId: mapRef.id, characterId: characterRef.id },
    };
  }
  if (first.warning !== null) {
    pushWarning(warnings, first.warning);
  }
  const defaults: IndexedTheme = { id: DEFAULT_MAP_ID, source: "builtin" };
  const defaultCharacter: IndexedTheme = {
    id: DEFAULT_CHARACTER_ID,
    source: "builtin",
  };
  if (isDefaultPair(mapRef, characterRef)) {
    return {
      map: null,
      character: null,
      mapRef: defaults,
      characterRef: defaultCharacter,
      selection: { mapId: DEFAULT_MAP_ID, characterId: DEFAULT_CHARACTER_ID },
    };
  }
  const fallback = await loadBoth(defaults, defaultCharacter, fetchImpl);
  if (fallback.warning !== null) {
    pushWarning(warnings, fallback.warning);
  } else if (first.warning === null) {
    pushWarning(
      warnings,
      `Could not load theme.json. Loading map ${DEFAULT_MAP_ID} and character ${DEFAULT_CHARACTER_ID}.`,
    );
  }
  return {
    map: fallback.map,
    character: fallback.character,
    mapRef: defaults,
    characterRef: defaultCharacter,
    selection: { mapId: DEFAULT_MAP_ID, characterId: DEFAULT_CHARACTER_ID },
  };
}

function isDefaultPair(
  mapRef: IndexedTheme,
  characterRef: IndexedTheme,
): boolean {
  return (
    mapRef.id === DEFAULT_MAP_ID &&
    mapRef.source === "builtin" &&
    characterRef.id === DEFAULT_CHARACTER_ID &&
    characterRef.source === "builtin"
  );
}

async function loadBoth(
  mapRef: IndexedTheme,
  characterRef: IndexedTheme,
  fetchImpl: ThemeFetch,
): Promise<{
  readonly map: MapTheme | null;
  readonly character: CharacterTheme | null;
  readonly warning: string | null;
}> {
  const mapLoaded = await loadOne(mapRef, "map", fetchImpl);
  const characterLoaded = await loadOne(characterRef, "character", fetchImpl);
  const map =
    mapLoaded.theme !== null && mapLoaded.theme.type === "map"
      ? mapLoaded.theme
      : null;
  const character =
    characterLoaded.theme !== null && characterLoaded.theme.type === "character"
      ? characterLoaded.theme
      : null;
  const warning = mapLoaded.warning ?? characterLoaded.warning;
  if (map === null || character === null) {
    return { map: null, character: null, warning };
  }
  return { map, character, warning: null };
}

async function loadOne(
  ref: IndexedTheme,
  expected: "map" | "character",
  fetchImpl: ThemeFetch,
): Promise<LoadedTheme> {
  const url = themeUrl(ref);
  let response: ThemeResponse;
  try {
    response = await fetchImpl(url);
  } catch {
    return {
      theme: null,
      warning: `Could not fetch ${url}. Loading map ${DEFAULT_MAP_ID} and character ${DEFAULT_CHARACTER_ID}.`,
    };
  }
  if (!response.ok) {
    return {
      theme: null,
      warning: `Theme ${ref.id} was not found. Loading map ${DEFAULT_MAP_ID} and character ${DEFAULT_CHARACTER_ID}.`,
    };
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return {
      theme: null,
      warning: `Theme ${ref.id} was not valid JSON. Loading map ${DEFAULT_MAP_ID} and character ${DEFAULT_CHARACTER_ID}.`,
    };
  }
  const parsed = parseTheme(body);
  if (!parsed.ok) {
    return { theme: null, warning: parsed.warning };
  }
  if (parsed.theme.type !== expected) {
    return {
      theme: null,
      warning:
        `Theme ${ref.id} is a ${parsed.theme.type}, not a ${expected}. ` +
        `Loading map ${DEFAULT_MAP_ID} and character ${DEFAULT_CHARACTER_ID}.`,
    };
  }
  return { theme: parsed.theme, warning: null };
}
