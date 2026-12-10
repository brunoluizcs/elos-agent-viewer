import type { Scene } from "@agent-viewer/renderer-port";
import { useCallback, useEffect, useState, type MouseEvent } from "react";

import {
  loadCatalog,
  readThemeQuery,
  type LoadedCatalog,
  type ThemeChoice,
} from "./pixel/catalog";
import { PixelStage, type PixelEntry } from "./pixel/PixelStage";
import { ThemeControls } from "./pixel/ThemeControls";
import { DEFAULT_CHARACTER_ID, DEFAULT_MAP_ID } from "./pixel/parse-theme";
import {
  createSwimlaneRenderer,
  type SwimlaneRenderer,
} from "./timeline/create-swimlane-renderer";
import { FixturePicker } from "./timeline/FixturePicker";
import { Legend } from "./timeline/Legend";
import { SceneDetail } from "./timeline/SceneDetail";
import { SwimlaneTimeline } from "./timeline/SwimlaneTimeline";
import { timelineExtentPx } from "./timeline/layout";
import { useFollowScroll } from "./timeline/use-follow-scroll";

export type AppProps = {
  /** When set, playback uses this time and does not start the page timer. */
  readonly timeMs?: number;
};

export function App({ timeMs }: AppProps = {}) {
  const initialQuery = readThemeQuery(
    typeof window === "undefined" ? "" : window.location.search,
  );
  const [view, setView] = useState(initialQuery.view);
  const [mapId, setMapId] = useState<string | null>(initialQuery.mapId);
  const [characterId, setCharacterId] = useState<string | null>(
    initialQuery.characterId,
  );
  const [fixtureId, setFixtureId] = useState<string | null>(null);
  const [scenes, setScenes] = useState<readonly Scene[]>([]);
  const [internalClock, setInternalClock] = useState(0);
  const [entry, setEntry] = useState<PixelEntry>("play");
  const [catalog, setCatalog] = useState<LoadedCatalog | null>(null);
  const [swimlane, setSwimlane] = useState<SwimlaneRenderer>(() =>
    createSwimlaneRenderer(),
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const clockMs = timeMs ?? internalClock;
  const displayMap = catalog?.selection.mapId ?? mapId ?? DEFAULT_MAP_ID;
  const displayCharacter =
    catalog?.selection.characterId ?? characterId ?? DEFAULT_CHARACTER_ID;
  const follow = useFollowScroll(fixtureId, timelineExtentPx(scenes));
  const selected = findScene(scenes, selectedId);

  useEffect(() => {
    if (timeMs !== undefined || fixtureId === null) {
      return;
    }
    let frame = 0;
    let last = performance.now();
    const step = (now: number) => {
      const elapsed = now - last;
      last = now;
      if (elapsed > 0) {
        setInternalClock((current) => current + elapsed);
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [timeMs, fixtureId]);

  useEffect(() => {
    let cancelled = false;
    void loadCatalog({ mapId, characterId })
      .then((loaded) => {
        if (!cancelled) {
          setCatalog(loaded);
        }
      })
      .catch((error: unknown) => {
        const message =
          error instanceof Error ? error.message : "unknown error";
        console.warn(`Could not load the theme catalog (${message}).`);
      });
    return () => {
      cancelled = true;
    };
  }, [mapId, characterId]);

  const handleScenes = useCallback(
    (id: string, loaded: readonly Scene[]) => {
      setSwimlane(rendererForScenes(loaded));
      setScenes(loaded);
      setFixtureId(id);
      setSelectedId(null);
      if (view === "pixel") {
        setEntry("play");
      }
      if (timeMs === undefined) {
        setInternalClock(0);
      }
    },
    [timeMs, view],
  );

  function handleTheme(choice: ThemeChoice): void {
    const enteringPixel = choice.view === "pixel" && view !== "pixel";
    const themeChanged =
      choice.mapId !== mapId || choice.characterId !== characterId;
    if (choice.view === "pixel" && (enteringPixel || themeChanged)) {
      setEntry("hydrate");
    }
    setView(choice.view);
    setMapId(choice.mapId);
    setCharacterId(choice.characterId);
  }

  function handleTimelineClick(event: MouseEvent<HTMLDivElement>): void {
    const id = sceneIdFromEventTarget(event.target);
    if (id === null) {
      return;
    }
    setSelectedId(id);
  }

  const pixelReady =
    view === "pixel" &&
    catalog?.map !== null &&
    catalog?.map !== undefined &&
    catalog.character !== null &&
    catalog.character !== undefined;

  return (
    <main data-clock-ms={String(clockMs)}>
      <h1>Agent Viewer</h1>
      <FixturePicker selectedId={fixtureId} onScenes={handleScenes} />
      <ThemeControls
        view={view}
        mapId={displayMap}
        characterId={displayCharacter}
        maps={catalog?.maps ?? [DEFAULT_MAP_ID]}
        characters={catalog?.characters ?? [DEFAULT_CHARACTER_ID]}
        onChange={handleTheme}
      />
      {catalog === null ? null : <ThemeWarnings warnings={catalog.warnings} />}
      {view === "swimlane" ? (
        <>
          <div
            ref={follow.viewportRef}
            data-following={follow.following ? "true" : "false"}
            onClick={handleTimelineClick}
          >
            <SwimlaneTimeline renderer={swimlane} />
          </div>
          <SceneDetail scene={selected} />
          <Legend />
        </>
      ) : null}
      {pixelReady && catalog?.map && catalog.character ? (
        <PixelStage
          key={`${fixtureId ?? ""}:${catalog.selection.mapId}:${catalog.selection.characterId}`}
          scenes={scenes}
          timeMs={clockMs}
          map={catalog.map}
          character={catalog.character}
          mapBaseUrl={catalog.mapBaseUrl ?? undefined}
          characterBaseUrl={catalog.characterBaseUrl ?? undefined}
          entry={entry}
        />
      ) : null}
    </main>
  );
}

function ThemeWarnings({ warnings }: { readonly warnings: readonly string[] }) {
  if (warnings.length === 0) {
    return null;
  }
  return (
    <div>
      {warnings.map((warning) => (
        <p key={warning} role="status">
          {warning}
        </p>
      ))}
    </div>
  );
}

function rendererForScenes(scenes: readonly Scene[]): SwimlaneRenderer {
  const renderer = createSwimlaneRenderer();
  for (const scene of scenes) {
    renderer.render(scene);
  }
  return renderer;
}

function findScene(scenes: readonly Scene[], id: string | null): Scene | null {
  if (id === null) {
    return null;
  }
  return scenes.find((scene) => scene.id === id) ?? null;
}

function sceneIdFromEventTarget(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) {
    return null;
  }
  const block = target.closest("[data-scene-id]");
  if (!(block instanceof HTMLElement)) {
    return null;
  }
  const id = block.dataset.sceneId;
  if (id === undefined || id.length === 0) {
    return null;
  }
  return id;
}
