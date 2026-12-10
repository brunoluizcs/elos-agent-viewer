import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  BUILTIN_INDEX_URL,
  LOCAL_INDEX_URL,
  loadCatalog,
  readThemeQuery,
  writeThemeQuery,
  type ThemeFetch,
} from "./catalog";

let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  warn.mockRestore();
});

const directions = { up: 1, down: 0, left: 2, right: 3 };

function mapDocument(id: string): unknown {
  return {
    id,
    type: "map",
    tileSize: 16,
    scale: 3,
    walkSpeed: 4,
    overflowOffset: { x: 1, y: 0 },
    collisionLayer: "collision",
    objectLayer: "stations",
    tiledFile: `${id}.tmj`,
  };
}

function characterDocument(id: string): unknown {
  return {
    id,
    type: "character",
    frameWidth: 32,
    frameHeight: 32,
    animations: { idle: directions, walk: directions },
    variants: ["blue"],
  };
}

function scriptedFetch(
  routes: Readonly<
    Record<
      string,
      {
        readonly ok?: boolean;
        readonly body: unknown;
        readonly badJson?: boolean;
      }
    >
  >,
): { readonly fetch: ThemeFetch; readonly calls: string[] } {
  const calls: string[] = [];
  const fetchImpl: ThemeFetch = async (url) => {
    calls.push(url);
    const route = routes[url];
    if (route === undefined) {
      return { ok: false, json: async () => ({}) };
    }
    return {
      ok: route.ok ?? true,
      json: async () => {
        if (route.badJson === true) {
          throw new Error("bad json");
        }
        return route.body;
      },
    };
  };
  return { fetch: fetchImpl, calls };
}

describe("readThemeQuery", () => {
  it("REQ-18: reads map and character ids", () => {
    expect(readThemeQuery("?map=masmorra&char=ninja")).toEqual({
      view: "pixel",
      mapId: "masmorra",
      characterId: "ninja",
    });
  });

  it("REQ-18: missing and invalid view values are pixel", () => {
    expect(readThemeQuery("").view).toBe("pixel");
    expect(readThemeQuery("?view=nope").view).toBe("pixel");
    expect(readThemeQuery("?view=swimlane").view).toBe("swimlane");
  });

  it("REQ-18: writes map and character onto the query", () => {
    const search = writeThemeQuery("?view=swimlane", {
      view: "pixel",
      mapId: "escritorio",
      characterId: "ninja",
    });
    expect(search).toContain("map=escritorio");
    expect(search).toContain("char=ninja");
    expect(search).toContain("view=pixel");
  });
});

describe("loadCatalog", () => {
  it("REQ-18: a missing map id falls back to escritorio only", async () => {
    const { fetch, calls } = scriptedFetch({
      [BUILTIN_INDEX_URL]: {
        body: { maps: ["escritorio", "masmorra"], characters: ["ninja"] },
      },
      [LOCAL_INDEX_URL]: { ok: false, body: {} },
      "/themes/escritorio/theme.json": { body: mapDocument("escritorio") },
      "/themes/ninja/theme.json": { body: characterDocument("ninja") },
    });

    const catalog = await loadCatalog(
      { mapId: "missing", characterId: "ninja" },
      fetch,
    );

    expect(catalog.selection).toEqual({
      mapId: "escritorio",
      characterId: "ninja",
    });
    expect(catalog.map?.id).toBe("escritorio");
    expect(catalog.character?.id).toBe("ninja");
    expect(
      catalog.warnings.some((warning) => warning.includes("missing")),
    ).toBe(true);
    expect(
      catalog.warnings.some((warning) => warning.includes("Character")),
    ).toBe(false);
    expect(calls).toContain("/themes/escritorio/theme.json");
    expect(calls).not.toContain("/themes/missing/theme.json");
  });

  it("REQ-20: a missing built-in index warns and uses escritorio + ninja", async () => {
    const { fetch, calls } = scriptedFetch({
      [BUILTIN_INDEX_URL]: { ok: false, body: {} },
      [LOCAL_INDEX_URL]: { body: { maps: ["cabin"], characters: [] } },
      "/themes/escritorio/theme.json": { body: mapDocument("escritorio") },
      "/themes/ninja/theme.json": { body: characterDocument("ninja") },
    });

    const catalog = await loadCatalog(
      { mapId: "cabin", characterId: null },
      fetch,
    );

    expect(catalog.selection).toEqual({
      mapId: "escritorio",
      characterId: "ninja",
    });
    expect(catalog.maps).toEqual(["escritorio"]);
    expect(catalog.characters).toEqual(["ninja"]);
    expect(warn).toHaveBeenCalled();
    expect(calls).toContain("/themes/escritorio/theme.json");
    expect(calls).not.toContain("/themes/local/cabin/theme.json");
  });

  it("REQ-20: an invalid built-in index warns and uses the default pair", async () => {
    const { fetch } = scriptedFetch({
      [BUILTIN_INDEX_URL]: { body: { maps: "escritorio" } },
      [LOCAL_INDEX_URL]: { ok: false, body: {} },
      "/themes/escritorio/theme.json": { body: mapDocument("escritorio") },
      "/themes/ninja/theme.json": { body: characterDocument("ninja") },
    });

    const catalog = await loadCatalog(
      { mapId: null, characterId: null },
      fetch,
    );

    expect(catalog.selection).toEqual({
      mapId: "escritorio",
      characterId: "ninja",
    });
    expect(catalog.warnings[0]).toContain("escritorio");
    expect(catalog.warnings[0]).toContain("ninja");
  });

  it("REQ-20: an invalid local index warns and uses the default pair", async () => {
    const { fetch, calls } = scriptedFetch({
      [BUILTIN_INDEX_URL]: {
        body: { maps: ["masmorra"], characters: ["ninja"] },
      },
      [LOCAL_INDEX_URL]: { body: { maps: 1 } },
      "/themes/escritorio/theme.json": { body: mapDocument("escritorio") },
      "/themes/ninja/theme.json": { body: characterDocument("ninja") },
    });

    const catalog = await loadCatalog(
      { mapId: "masmorra", characterId: "ninja" },
      fetch,
    );

    expect(catalog.selection).toEqual({
      mapId: "escritorio",
      characterId: "ninja",
    });
    expect(catalog.maps).not.toContain("masmorra");
    expect(warn).toHaveBeenCalled();
    expect(calls).toContain("/themes/escritorio/theme.json");
    expect(calls).not.toContain("/themes/masmorra/theme.json");
  });

  it("REQ-20: a missing local index is an empty list", async () => {
    const { fetch } = scriptedFetch({
      [BUILTIN_INDEX_URL]: {
        body: { maps: ["escritorio", "masmorra"], characters: ["ninja"] },
      },
      [LOCAL_INDEX_URL]: { ok: false, body: {} },
      "/themes/masmorra/theme.json": { body: mapDocument("masmorra") },
      "/themes/ninja/theme.json": { body: characterDocument("ninja") },
    });

    const catalog = await loadCatalog(
      { mapId: "masmorra", characterId: "ninja" },
      fetch,
    );

    expect(catalog.maps).toEqual(["escritorio", "masmorra"]);
    expect(catalog.characters).toEqual(["ninja"]);
    expect(catalog.selection).toEqual({
      mapId: "masmorra",
      characterId: "ninja",
    });
    expect(catalog.warnings).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("REQ-20: invalid theme.json warns and loads escritorio + ninja", async () => {
    const { fetch, calls } = scriptedFetch({
      [BUILTIN_INDEX_URL]: {
        body: { maps: ["cabin", "escritorio"], characters: ["ninja"] },
      },
      [LOCAL_INDEX_URL]: { ok: false, body: {} },
      "/themes/cabin/theme.json": { body: { id: "cabin" } },
      "/themes/escritorio/theme.json": { body: mapDocument("escritorio") },
      "/themes/ninja/theme.json": { body: characterDocument("ninja") },
    });

    const catalog = await loadCatalog(
      { mapId: "cabin", characterId: "ninja" },
      fetch,
    );

    expect(catalog.selection).toEqual({
      mapId: "escritorio",
      characterId: "ninja",
    });
    expect(catalog.map?.id).toBe("escritorio");
    expect(catalog.character?.id).toBe("ninja");
    expect(catalog.mapBaseUrl).toBe("/themes/escritorio");
    expect(warn).toHaveBeenCalled();
    expect(calls).toContain("/themes/escritorio/theme.json");
  });

  it("loads a local theme from /themes/local", async () => {
    const { fetch, calls } = scriptedFetch({
      [BUILTIN_INDEX_URL]: {
        body: { maps: ["escritorio"], characters: ["ninja"] },
      },
      [LOCAL_INDEX_URL]: { body: { maps: ["cabin"], characters: [] } },
      "/themes/local/cabin/theme.json": { body: mapDocument("cabin") },
      "/themes/ninja/theme.json": { body: characterDocument("ninja") },
    });

    const catalog = await loadCatalog(
      { mapId: "cabin", characterId: "ninja" },
      fetch,
    );

    expect(catalog.selection.mapId).toBe("cabin");
    expect(catalog.mapBaseUrl).toBe("/themes/local/cabin");
    expect(calls).toContain("/themes/local/cabin/theme.json");
  });

  it("treats a thrown built-in index fetch as missing", async () => {
    const fetchImpl: ThemeFetch = async (url) => {
      if (url === BUILTIN_INDEX_URL) {
        throw new Error("offline");
      }
      if (url === LOCAL_INDEX_URL) {
        return { ok: false, json: async () => ({}) };
      }
      if (url === "/themes/escritorio/theme.json") {
        return { ok: true, json: async () => mapDocument("escritorio") };
      }
      if (url === "/themes/ninja/theme.json") {
        return { ok: true, json: async () => characterDocument("ninja") };
      }
      return { ok: false, json: async () => ({}) };
    };

    const catalog = await loadCatalog(
      { mapId: null, characterId: null },
      fetchImpl,
    );

    expect(catalog.selection).toEqual({
      mapId: "escritorio",
      characterId: "ninja",
    });
    expect(warn).toHaveBeenCalled();
  });

  it("REQ-36: a local character beside a builtin map uses the local folder", async () => {
    const { fetch } = scriptedFetch({
      [BUILTIN_INDEX_URL]: {
        body: { maps: ["escritorio"], characters: ["ninja"] },
      },
      [LOCAL_INDEX_URL]: { body: { maps: [], characters: ["hero"] } },
      "/themes/escritorio/theme.json": { body: mapDocument("escritorio") },
      "/themes/local/hero/theme.json": { body: characterDocument("hero") },
    });

    const catalog = await loadCatalog(
      { mapId: "escritorio", characterId: "hero" },
      fetch,
    );

    expect(catalog.character?.id).toBe("hero");
    expect(catalog.characterBaseUrl).toBe("/themes/local/hero");
  });

  it("REQ-36: builtin ninja uses the builtin folder", async () => {
    const { fetch } = scriptedFetch({
      [BUILTIN_INDEX_URL]: {
        body: { maps: ["escritorio"], characters: ["ninja"] },
      },
      [LOCAL_INDEX_URL]: { ok: false, body: {} },
      "/themes/escritorio/theme.json": { body: mapDocument("escritorio") },
      "/themes/ninja/theme.json": { body: characterDocument("ninja") },
    });

    const catalog = await loadCatalog(
      { mapId: "escritorio", characterId: "ninja" },
      fetch,
    );

    expect(catalog.character?.id).toBe("ninja");
    expect(catalog.characterBaseUrl).toBe("/themes/ninja");
  });

  it("REQ-36: a local character id with a space is encoded", async () => {
    const { fetch } = scriptedFetch({
      [BUILTIN_INDEX_URL]: {
        body: { maps: ["escritorio"], characters: ["ninja"] },
      },
      [LOCAL_INDEX_URL]: { body: { maps: [], characters: ["my hero"] } },
      "/themes/escritorio/theme.json": { body: mapDocument("escritorio") },
      "/themes/local/my%20hero/theme.json": {
        body: characterDocument("my hero"),
      },
    });

    const catalog = await loadCatalog(
      { mapId: "escritorio", characterId: "my hero" },
      fetch,
    );

    expect(catalog.character?.id).toBe("my hero");
    expect(catalog.characterBaseUrl).toBe("/themes/local/my%20hero");
  });

  it("REQ-36: an invalid local character falls back to builtin ninja", async () => {
    const { fetch } = scriptedFetch({
      [BUILTIN_INDEX_URL]: {
        body: { maps: ["escritorio"], characters: ["ninja"] },
      },
      [LOCAL_INDEX_URL]: { body: { maps: [], characters: ["hero"] } },
      "/themes/escritorio/theme.json": { body: mapDocument("escritorio") },
      "/themes/local/hero/theme.json": { badJson: true, body: {} },
      "/themes/ninja/theme.json": { body: characterDocument("ninja") },
    });

    const catalog = await loadCatalog(
      { mapId: "escritorio", characterId: "hero" },
      fetch,
    );

    expect(catalog.character?.id).toBe("ninja");
    expect(catalog.characterBaseUrl).toBe("/themes/ninja");
  });

  it("REQ-36: an invalid default ninja document leaves the character base null", async () => {
    const { fetch } = scriptedFetch({
      [BUILTIN_INDEX_URL]: {
        body: { maps: ["escritorio"], characters: ["ninja"] },
      },
      [LOCAL_INDEX_URL]: { ok: false, body: {} },
      "/themes/escritorio/theme.json": { body: mapDocument("escritorio") },
      "/themes/ninja/theme.json": { badJson: true, body: {} },
    });

    const catalog = await loadCatalog(
      { mapId: "escritorio", characterId: "ninja" },
      fetch,
    );

    expect(catalog.character).toBeNull();
    expect(catalog.characterBaseUrl).toBeNull();
  });
});
