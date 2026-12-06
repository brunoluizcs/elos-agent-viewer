/**
 * Composition root for V1 scene fixtures (ADR-0008).
 * Vitest runs this module so it can import package sources by relative path.
 * apps/viewer loads only the JSON this writes.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { format, resolveConfig } from "prettier";

import { parseCursorJsonl } from "../packages/adapter-cursor/src/parse-cursor-jsonl.js";
import type { Scene } from "../packages/renderer-port/src/renderer.js";
import {
  createFakeClock,
  createStateEngine,
} from "../packages/state-engine/src/index.js";

/** Demo captures committed as scene JSON. Stems match adapter fixture names. */
export const SCENE_FIXTURE_STEMS = [
  "read.no-partial",
  "subagent.no-partial",
  "failed.no-partial",
  "edit-test.no-partial",
] as const;

const DEFAULT_MIN_DURATION_MS = 600;
const MAX_DRAIN_TICKS = 10_000;
const EMPTY_TICKS_TO_STOP = 3;

export type BuildSceneFixturesOptions = {
  /** Repo root. Defaults to the parent of `scripts/`. */
  readonly repoRoot?: string;
  /** Fixture stems without `.jsonl`. Defaults to {@link SCENE_FIXTURE_STEMS}. */
  readonly stems?: readonly string[];
  /** Passed to the engine and to each clock advance. Default 600. */
  readonly minDurationMs?: number;
};

export type BuiltSceneFixture = {
  readonly stem: string;
  readonly outputPath: string;
  readonly scenes: readonly Scene[];
};

function repoRootFromHere(): string {
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
}

function assertStem(stem: string): void {
  if (stem.length === 0 || stem.includes("/") || stem.includes("\\")) {
    throw new Error(`Invalid scene fixture stem: ${stem}`);
  }
  if (stem === "." || stem === ".." || stem.includes("..")) {
    throw new Error(`Invalid scene fixture stem: ${stem}`);
  }
}

/**
 * Ingest every event, then tick/advance until three empty ticks in a row.
 * Each scene id keeps its latest snapshot.
 */
function drainScenes(
  events: ReturnType<typeof parseCursorJsonl>,
  minDurationMs: number,
): Scene[] {
  const clock = createFakeClock();
  const engine = createStateEngine({ clock, minDurationMs });
  for (const event of events) {
    engine.ingest(event);
  }

  const byId = new Map<string, Scene>();
  let emptyStreak = 0;

  for (let tick = 0; tick < MAX_DRAIN_TICKS; tick += 1) {
    const changes = engine.tick();
    for (const change of changes) {
      byId.set(change.id, change);
    }
    clock.advance(minDurationMs);
    if (changes.length === 0) {
      emptyStreak += 1;
      if (emptyStreak >= EMPTY_TICKS_TO_STOP) {
        return Array.from(byId.values());
      }
      continue;
    }
    emptyStreak = 0;
  }

  throw new Error(`Scene drain did not settle after ${MAX_DRAIN_TICKS} ticks`);
}

/**
 * Reads adapter JSONL fixtures and writes Scene JSON for the viewer.
 * Output is formatted with Prettier so a later run does not churn the diff.
 */
export async function buildSceneFixtures(
  options: BuildSceneFixturesOptions = {},
): Promise<BuiltSceneFixture[]> {
  const repoRoot = options.repoRoot ?? repoRootFromHere();
  const stems = options.stems ?? SCENE_FIXTURE_STEMS;
  const minDurationMs = options.minDurationMs ?? DEFAULT_MIN_DURATION_MS;
  const fixturesDir = path.join(repoRoot, "packages/adapter-cursor/fixtures");
  const outputDir = path.join(repoRoot, "apps/viewer/public/fixtures/scenes");
  mkdirSync(outputDir, { recursive: true });
  const prettierConfig = (await resolveConfig(outputDir)) ?? {};

  const built: BuiltSceneFixture[] = [];
  for (const stem of stems) {
    assertStem(stem);
    const jsonlPath = path.join(fixturesDir, `${stem}.jsonl`);
    const scenes = drainScenes(
      parseCursorJsonl(readFileSync(jsonlPath, "utf8")),
      minDurationMs,
    );
    const outputPath = path.join(outputDir, `${stem}.scenes.json`);
    const json = await format(JSON.stringify(scenes), {
      ...prettierConfig,
      filepath: outputPath,
      parser: "json",
    });
    writeFileSync(outputPath, json);
    built.push({ stem, outputPath, scenes });
  }
  return built;
}
