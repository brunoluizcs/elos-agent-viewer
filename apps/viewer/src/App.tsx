import type { Scene } from "@agent-viewer/renderer-port";
import {
  useCallback,
  useState,
  useSyncExternalStore,
  type MouseEvent,
} from "react";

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

export function App() {
  const [fixtureId, setFixtureId] = useState<string | null>(null);
  const [renderer, setRenderer] = useState(() => createSwimlaneRenderer());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const scenes = useSyncExternalStore(
    renderer.subscribe,
    renderer.getSnapshots,
    renderer.getSnapshots,
  );
  const follow = useFollowScroll(fixtureId, timelineExtentPx(scenes));
  const selected = findScene(scenes, selectedId);

  const handleScenes = useCallback((id: string, loaded: readonly Scene[]) => {
    setRenderer(rendererForScenes(loaded));
    setFixtureId(id);
    setSelectedId(null);
  }, []);

  function handleTimelineClick(event: MouseEvent<HTMLDivElement>): void {
    const id = sceneIdFromEventTarget(event.target);
    if (id === null) {
      return;
    }
    setSelectedId(id);
  }

  return (
    <main>
      <h1>Agent Viewer</h1>
      <FixturePicker selectedId={fixtureId} onScenes={handleScenes} />
      <div
        ref={follow.viewportRef}
        data-following={follow.following ? "true" : "false"}
        onClick={handleTimelineClick}
      >
        <SwimlaneTimeline renderer={renderer} />
      </div>
      <SceneDetail scene={selected} />
      <Legend />
    </main>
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
