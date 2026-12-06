import type { Scene, SceneStatus } from "@agent-viewer/renderer-port";
import { useRef, useState } from "react";

export const SCENE_FIXTURE_IDS = [
  "read.no-partial",
  "subagent.no-partial",
  "failed.no-partial",
  "edit-test.no-partial",
] as const;

type FixturePickerProps = {
  readonly selectedId: string | null;
  readonly onScenes: (fixtureId: string, scenes: readonly Scene[]) => void;
};

export function sceneFixtureUrl(fixtureId: string): string {
  return `/fixtures/scenes/${fixtureId}.scenes.json`;
}

export function FixturePicker({ selectedId, onScenes }: FixturePickerProps) {
  const [error, setError] = useState<string | null>(null);
  const requestSeq = useRef(0);

  async function handleChange(fixtureId: string): Promise<void> {
    if (fixtureId.length === 0) {
      return;
    }

    const requestId = ++requestSeq.current;
    setError(null);

    try {
      const response = await fetch(sceneFixtureUrl(fixtureId));
      if (requestId !== requestSeq.current) {
        return;
      }
      if (!response.ok) {
        setError(`Could not load ${fixtureId}`);
        return;
      }

      const body: unknown = await response.json();
      if (requestId !== requestSeq.current) {
        return;
      }

      const scenes = parseSceneList(body);
      setError(null);
      onScenes(fixtureId, scenes);
    } catch {
      if (requestId !== requestSeq.current) {
        return;
      }
      setError(`Could not load ${fixtureId}`);
    }
  }

  return (
    <div>
      <label htmlFor="scene-fixture">Scene fixture</label>
      <select
        id="scene-fixture"
        value={selectedId ?? ""}
        onChange={(event) => {
          void handleChange(event.target.value);
        }}
      >
        <option value="">Choose a fixture</option>
        {SCENE_FIXTURE_IDS.map((fixtureId) => (
          <option key={fixtureId} value={fixtureId}>
            {fixtureId}
          </option>
        ))}
      </select>
      {error === null ? null : <p role="alert">{error}</p>}
    </div>
  );
}

function parseSceneList(body: unknown): readonly Scene[] {
  if (!Array.isArray(body) || !body.every(isScene)) {
    throw new Error("Scene fixture must be an array of scenes");
  }
  return body;
}

function isScene(value: unknown): value is Scene {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  return (
    hasText(value, "id") &&
    hasText(value, "actor") &&
    hasText(value, "scene") &&
    hasStringArray(value, "targets") &&
    hasFiniteNumber(value, "startedAt") &&
    hasFiniteNumber(value, "minDuration") &&
    hasStatus(value) &&
    hasStringArray(value, "sourceEvents")
  );
}

function hasText(value: object, key: "id" | "actor" | "scene"): boolean {
  const field = ownValue(value, key);
  return typeof field === "string" && field.length > 0;
}

function hasFiniteNumber(
  value: object,
  key: "startedAt" | "minDuration",
): boolean {
  const field = ownValue(value, key);
  return typeof field === "number" && Number.isFinite(field);
}

function hasStringArray(
  value: object,
  key: "targets" | "sourceEvents",
): boolean {
  const field = ownValue(value, key);
  if (!Array.isArray(field)) {
    return false;
  }
  for (const item of field) {
    if (typeof item !== "string") {
      return false;
    }
  }
  return true;
}

function ownValue(value: object, key: string): unknown {
  if (!Object.hasOwn(value, key)) {
    return undefined;
  }
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  if (descriptor === undefined || !("value" in descriptor)) {
    return undefined;
  }
  return descriptor.value;
}

function hasStatus(value: object): value is { status: SceneStatus } {
  return (
    "status" in value &&
    (value.status === "active" ||
      value.status === "done" ||
      value.status === "failed")
  );
}
