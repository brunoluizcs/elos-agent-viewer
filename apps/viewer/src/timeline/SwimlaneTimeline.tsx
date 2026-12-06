import type { SceneStatus } from "@agent-viewer/renderer-port";
import { useSyncExternalStore } from "react";

import type { SwimlaneRenderer } from "./create-swimlane-renderer";
import {
  blockLabel,
  blockLeftPx,
  blockWidthPx,
  lanesForScenes,
  timelineExtentPx,
} from "./layout";
import { colorClassForScene } from "./scene-colors";
import "./timeline.css";

const PULSE_CLASS = "scene-pulse";

type SwimlaneTimelineProps = {
  readonly renderer: SwimlaneRenderer;
};

function blockClassName(scene: string, status: SceneStatus): string {
  const color = colorClassForScene(scene, status);
  if (status === "active") {
    return `swimlane-block ${color} ${PULSE_CLASS}`;
  }
  return `swimlane-block ${color}`;
}

export function SwimlaneTimeline({ renderer }: SwimlaneTimelineProps) {
  const scenes = useSyncExternalStore(
    renderer.subscribe,
    renderer.getSnapshots,
    renderer.getSnapshots,
  );
  const lanes = lanesForScenes(scenes);
  const extent = timelineExtentPx(scenes);

  return (
    <div className="swimlane">
      {lanes.map((lane) => (
        <section
          key={lane.actor}
          className="swimlane-lane"
          aria-label={lane.actor}
          data-actor={lane.actor}
        >
          <div className="swimlane-actor">{lane.actor}</div>
          <div className="swimlane-track" style={{ width: `${extent}px` }}>
            {lane.scenes.map((scene) => (
              <div
                key={scene.id}
                className={blockClassName(scene.scene, scene.status)}
                data-scene-id={scene.id}
                style={{
                  left: `${blockLeftPx(scene.startedAt)}px`,
                  width: `${blockWidthPx(scene.minDuration)}px`,
                }}
              >
                {blockLabel(scene.scene, scene.targets)}
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
