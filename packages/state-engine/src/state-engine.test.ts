import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { DomainEvent } from "@agent-viewer/domain";
import { describe, expect, it } from "vitest";

import { createFakeClock, createStateEngine } from "./index.js";
import { mapDomainKindToScene } from "./map-event-to-scene.js";

const SRC_DIR = path.dirname(fileURLToPath(import.meta.url));

function assertClockIsRequired(): void {
  // @ts-expect-error — createStateEngine requires an injected clock
  createStateEngine({});
}

function openEngine(minDurationMs?: number, startMs = 0) {
  const clock = createFakeClock(startMs);
  const engine = createStateEngine(
    minDurationMs === undefined ? { clock } : { clock, minDurationMs },
  );
  return { clock, engine };
}

function thinking(id: string): DomainEvent {
  return { id, kind: "Thinking", at: 1, text: "considering" };
}

function reading(id: string, filePath = "src/app.ts"): DomainEvent {
  return { id, kind: "ReadingFile", at: 2, path: filePath };
}

function editing(id: string): DomainEvent {
  return { id, kind: "EditingFile", at: 3, path: "src/edit.ts" };
}

function running(id: string): DomainEvent {
  return { id, kind: "RunningCommand", at: 4, command: "pnpm test" };
}

function toolCall(id: string): DomainEvent {
  return {
    id,
    kind: "ToolCall",
    at: 5,
    sourceType: "grep",
    payload: {},
  };
}

function productionSources(): string {
  return readdirSync(SRC_DIR)
    .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
    .map((name) => readFileSync(path.join(SRC_DIR, name), "utf8"))
    .join("\n");
}

describe("@agent-viewer/state-engine", () => {
  it("requires clock in factory options at compile time", () => {
    expect(assertClockIsRequired).toBeTypeOf("function");
  });

  it("starts a thinking scene with the default min duration", () => {
    const { engine } = openEngine();
    engine.ingest(thinking("think-1"));

    expect(engine.tick()).toEqual([
      {
        id: "scene-1",
        actor: "main",
        scene: "thinking",
        targets: [],
        startedAt: 0,
        minDuration: 600,
        status: "active",
        sourceEvents: ["think-1"],
      },
    ]);
    expect(engine.tick()).toEqual([]);
  });

  it("forms scenes with the caller min duration", () => {
    const { clock, engine } = openEngine(100);
    engine.ingest(thinking("think-1"));
    engine.ingest(reading("read-1"));

    expect(engine.tick()[0]).toMatchObject({
      scene: "thinking",
      minDuration: 100,
      status: "active",
    });

    clock.advance(99);
    expect(engine.tick()).toEqual([]);

    clock.advance(1);
    expect(engine.tick()[0]).toMatchObject({
      scene: "reading_file",
      minDuration: 100,
      startedAt: 100,
      status: "active",
      targets: ["src/app.ts"],
      sourceEvents: ["read-1"],
    });
  });

  it("starts the next scene only after the clock reaches min duration", () => {
    const { clock, engine } = openEngine();
    engine.ingest(thinking("think-1"));
    engine.ingest(reading("read-1"));

    const started = engine.tick();
    expect(started).toEqual([
      {
        id: "scene-1",
        actor: "main",
        scene: "thinking",
        targets: [],
        startedAt: 0,
        minDuration: 600,
        status: "active",
        sourceEvents: ["think-1"],
      },
    ]);

    clock.advance(599);
    expect(engine.tick()).toEqual([]);

    clock.advance(1);
    expect(engine.tick()).toEqual([
      {
        id: "scene-2",
        actor: "main",
        scene: "reading_file",
        targets: ["src/app.ts"],
        startedAt: 600,
        minDuration: 600,
        status: "active",
        sourceEvents: ["read-1"],
      },
    ]);
  });

  it("does not complete a scene when only time passes", () => {
    const { clock, engine } = openEngine();
    engine.ingest(thinking("think-1"));
    engine.tick();

    clock.advance(10_000);
    expect(engine.tick()).toEqual([]);
  });

  it("maps each domain kind to a stable scene string", () => {
    const cases: { event: DomainEvent; scene: string; targets: string[] }[] = [
      { event: thinking("think-1"), scene: "thinking", targets: [] },
      {
        event: reading("read-1", "src/a.ts"),
        scene: "reading_file",
        targets: ["src/a.ts"],
      },
      {
        event: editing("edit-1"),
        scene: "editing_file",
        targets: ["src/edit.ts"],
      },
      {
        event: running("cmd-1"),
        scene: "running_command",
        targets: ["pnpm test"],
      },
      {
        event: toolCall("tool-1"),
        scene: "tool_call",
        targets: ["grep"],
      },
    ];

    for (const sample of cases) {
      const { engine } = openEngine();
      engine.ingest(sample.event);
      expect(engine.tick()).toEqual([
        {
          id: "scene-1",
          actor: "main",
          scene: sample.scene,
          targets: sample.targets,
          startedAt: 0,
          minDuration: 600,
          status: "active",
          sourceEvents: [sample.event.id],
        },
      ]);
    }
  });

  it("stamps startedAt from the injected clock", () => {
    const { engine } = openEngine(undefined, 5_000);
    engine.ingest({ ...thinking("think-1"), at: 12 });

    expect(engine.tick()[0]?.startedAt).toBe(5_000);
  });

  it("does not emit a scene for SessionStarted", () => {
    const { engine } = openEngine();
    engine.ingest({ id: "start", kind: "SessionStarted", at: 0 });

    expect(engine.tick()).toEqual([]);

    engine.ingest(thinking("think-1"));
    expect(engine.tick()[0]).toMatchObject({
      actor: "main",
      scene: "thinking",
      sourceEvents: ["think-1"],
    });
  });

  it("does not invent a scene for Finished or Failed when nothing is open", () => {
    const { engine } = openEngine();

    expect(() => {
      engine.ingest({ id: "fin", kind: "Finished", at: 3 });
      engine.ingest({ id: "fail", kind: "Failed", at: 4, reason: "boom" });
    }).not.toThrow();

    expect(engine.tick()).toEqual([]);
  });

  it("does not throw on subagent lane events", () => {
    const { engine } = openEngine();

    expect(() => {
      engine.ingest({
        id: "sub-start",
        kind: "SubagentStarted",
        at: 1,
        name: "worker-a",
      });
      engine.ingest({
        id: "sub-end",
        kind: "SubagentFinished",
        at: 2,
        name: "worker-a",
      });
      engine.tick();
    }).not.toThrow();
  });

  it("leaves non-scene kinds unmapped", () => {
    expect(
      mapDomainKindToScene({ id: "start", kind: "SessionStarted", at: 0 }),
    ).toBeNull();
    expect(
      mapDomainKindToScene({ id: "fin", kind: "Finished", at: 1 }),
    ).toBeNull();
    expect(
      mapDomainKindToScene({
        id: "fail",
        kind: "Failed",
        at: 2,
        reason: "boom",
      }),
    ).toBeNull();
    expect(
      mapDomainKindToScene({
        id: "sub-start",
        kind: "SubagentStarted",
        at: 3,
        name: "worker-a",
      }),
    ).toBeNull();
    expect(
      mapDomainKindToScene({
        id: "sub-end",
        kind: "SubagentFinished",
        at: 4,
        name: "worker-a",
      }),
    ).toBeNull();
  });

  it("does not reference a wall clock in engine sources", () => {
    const sources = productionSources();
    expect(sources).not.toMatch(/Date\.now\b/);
    expect(sources).not.toMatch(/performance\.now\b/);
    expect(sources).not.toContain("setTimeout");
  });
});
