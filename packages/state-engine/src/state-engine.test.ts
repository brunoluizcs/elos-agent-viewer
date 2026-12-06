import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { DomainEvent } from "@agent-viewer/domain";
import { describe, expect, it } from "vitest";

import {
  addActor,
  createActorRoster,
  removeActor,
  rosterHas,
  shouldSynthesizeThinking,
} from "./actors.js";
import { coalesceLeadingSameKindAndActor } from "./coalesce.js";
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
    const next = engine.tick();
    expect(next[0]).toMatchObject({
      id: "scene-1",
      scene: "thinking",
      status: "done",
    });
    expect(next[1]).toMatchObject({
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
        id: "scene-1",
        actor: "main",
        scene: "thinking",
        targets: [],
        startedAt: 0,
        minDuration: 600,
        status: "done",
        sourceEvents: ["think-1"],
      },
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

  it("coalesces five consecutive ReadingFile events into one scene", () => {
    const { engine } = openEngine();
    for (let i = 1; i <= 5; i++) {
      engine.ingest(reading(`read-${i}`, `src/file-${i}.ts`));
    }

    expect(engine.tick()).toEqual([
      {
        id: "scene-1",
        actor: "main",
        scene: "reading_file",
        targets: [
          "src/file-1.ts",
          "src/file-2.ts",
          "src/file-3.ts",
          "src/file-4.ts",
          "src/file-5.ts",
        ],
        startedAt: 0,
        minDuration: 600,
        status: "active",
        sourceEvents: ["read-1", "read-2", "read-3", "read-4", "read-5"],
      },
    ]);
  });

  it("does not coalesce ReadingFile followed by EditingFile", () => {
    const { clock, engine } = openEngine();
    engine.ingest(reading("read-1", "src/a.ts"));
    engine.ingest(editing("edit-1"));

    expect(engine.tick()[0]).toMatchObject({
      scene: "reading_file",
      targets: ["src/a.ts"],
      sourceEvents: ["read-1"],
    });

    clock.advance(600);
    const next = engine.tick();
    expect(next[0]).toMatchObject({
      scene: "reading_file",
      status: "done",
      sourceEvents: ["read-1"],
    });
    expect(next[1]).toMatchObject({
      scene: "editing_file",
      targets: ["src/edit.ts"],
      sourceEvents: ["edit-1"],
    });
  });

  it("opens a thinking lane when a subagent starts", () => {
    const { engine } = openEngine();
    engine.ingest({
      id: "sub-start",
      kind: "SubagentStarted",
      at: 1,
      name: "worker-a",
    });

    expect(engine.tick()).toEqual([
      {
        id: "scene-1",
        actor: "worker-a",
        scene: "thinking",
        targets: [],
        startedAt: 0,
        minDuration: 600,
        status: "active",
        sourceEvents: ["sub-start"],
      },
    ]);
  });

  it("keeps main and a subagent active in parallel", () => {
    const { clock, engine } = openEngine();
    engine.ingest(thinking("think-1"));
    engine.ingest({
      id: "sub-start",
      kind: "SubagentStarted",
      at: 2,
      name: "worker-a",
    });
    engine.ingest(reading("read-1", "src/a.ts"));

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
      {
        id: "scene-2",
        actor: "worker-a",
        scene: "thinking",
        targets: [],
        startedAt: 0,
        minDuration: 600,
        status: "active",
        sourceEvents: ["sub-start"],
      },
    ]);

    clock.advance(600);
    expect(engine.tick()).toEqual([
      {
        id: "scene-1",
        actor: "main",
        scene: "thinking",
        targets: [],
        startedAt: 0,
        minDuration: 600,
        status: "done",
        sourceEvents: ["think-1"],
      },
      {
        id: "scene-3",
        actor: "main",
        scene: "reading_file",
        targets: ["src/a.ts"],
        startedAt: 600,
        minDuration: 600,
        status: "active",
        sourceEvents: ["read-1"],
      },
    ]);
  });

  it("does not open another scene when the subagent is already live", () => {
    const { engine } = openEngine();
    engine.ingest({
      id: "sub-start",
      kind: "SubagentStarted",
      at: 1,
      name: "worker-a",
    });
    engine.ingest({
      id: "sub-start-again",
      kind: "SubagentStarted",
      at: 2,
      name: "worker-a",
    });

    const changes = engine.tick();
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({
      actor: "worker-a",
      sourceEvents: ["sub-start"],
    });
  });

  it("removes a subagent so later ticks do not open that lane", () => {
    const { engine } = openEngine();
    engine.ingest({
      id: "sub-start",
      kind: "SubagentStarted",
      at: 1,
      name: "worker-a",
    });
    engine.tick();

    engine.ingest({
      id: "sub-end",
      kind: "SubagentFinished",
      at: 2,
      name: "worker-a",
    });
    expect(engine.tick()).toEqual([
      {
        id: "scene-1",
        actor: "worker-a",
        scene: "thinking",
        targets: [],
        startedAt: 0,
        minDuration: 600,
        status: "done",
        sourceEvents: ["sub-start"],
      },
    ]);

    engine.ingest(reading("read-1"));
    engine.ingest({
      id: "sub-end-again",
      kind: "SubagentFinished",
      at: 3,
      name: "worker-a",
    });
    const later = engine.tick();
    expect(later.some((change) => change.actor === "worker-a")).toBe(false);
    expect(later[0]).toMatchObject({
      actor: "main",
      scene: "reading_file",
      status: "active",
    });
  });

  it("fills a gap after ReadingFile with Thinking for main", () => {
    const { clock, engine } = openEngine();
    engine.ingest(reading("read-1", "src/a.ts"));
    expect(engine.tick()[0]).toMatchObject({
      id: "scene-1",
      scene: "reading_file",
      status: "active",
    });

    clock.advance(600);
    engine.ingest({
      id: "sub-start",
      kind: "SubagentStarted",
      at: 9,
      name: "worker-a",
    });

    expect(engine.tick()).toEqual([
      {
        id: "scene-2",
        actor: "worker-a",
        scene: "thinking",
        targets: [],
        startedAt: 600,
        minDuration: 600,
        status: "active",
        sourceEvents: ["sub-start"],
      },
      {
        id: "scene-1",
        actor: "main",
        scene: "reading_file",
        targets: ["src/a.ts"],
        startedAt: 0,
        minDuration: 600,
        status: "done",
        sourceEvents: ["read-1"],
      },
      {
        id: "scene-3",
        actor: "main",
        scene: "thinking",
        targets: [],
        startedAt: 600,
        minDuration: 600,
        status: "active",
        sourceEvents: [],
      },
    ]);
  });

  it("ends a running command as done when the next scene starts", () => {
    const { clock, engine } = openEngine();
    engine.ingest(running("cmd-1"));
    engine.ingest(thinking("think-2"));

    expect(engine.tick()).toEqual([
      {
        id: "scene-1",
        actor: "main",
        scene: "running_command",
        targets: ["pnpm test"],
        startedAt: 0,
        minDuration: 600,
        status: "active",
        sourceEvents: ["cmd-1"],
      },
    ]);

    clock.advance(600);
    expect(engine.tick()).toEqual([
      {
        id: "scene-1",
        actor: "main",
        scene: "running_command",
        targets: ["pnpm test"],
        startedAt: 0,
        minDuration: 600,
        status: "done",
        sourceEvents: ["cmd-1"],
      },
      {
        id: "scene-2",
        actor: "main",
        scene: "thinking",
        targets: [],
        startedAt: 600,
        minDuration: 600,
        status: "active",
        sourceEvents: ["think-2"],
      },
    ]);
  });

  it("fails the active scene when the session fails", () => {
    const { clock, engine } = openEngine();
    engine.ingest(running("cmd-1"));
    engine.ingest({
      id: "sub-start",
      kind: "SubagentStarted",
      at: 2,
      name: "worker-a",
    });
    engine.tick();

    engine.ingest({ id: "fail", kind: "Failed", at: 4, reason: "boom" });
    expect(engine.tick()).toEqual([
      {
        id: "scene-1",
        actor: "main",
        scene: "running_command",
        targets: ["pnpm test"],
        startedAt: 0,
        minDuration: 600,
        status: "failed",
        sourceEvents: ["cmd-1"],
      },
      {
        id: "scene-2",
        actor: "worker-a",
        scene: "thinking",
        targets: [],
        startedAt: 0,
        minDuration: 600,
        status: "failed",
        sourceEvents: ["sub-start"],
      },
    ]);

    clock.advance(10_000);
    engine.ingest(thinking("think-after"));
    expect(engine.tick()).toEqual([]);
  });

  it("completes open scenes when the session finishes", () => {
    const { engine } = openEngine();
    engine.ingest(running("cmd-1"));
    engine.ingest({
      id: "sub-start",
      kind: "SubagentStarted",
      at: 2,
      name: "worker-a",
    });
    engine.tick();

    engine.ingest({ id: "fin", kind: "Finished", at: 3 });
    expect(engine.tick()).toEqual([
      {
        id: "scene-1",
        actor: "main",
        scene: "running_command",
        targets: ["pnpm test"],
        startedAt: 0,
        minDuration: 600,
        status: "done",
        sourceEvents: ["cmd-1"],
      },
      {
        id: "scene-2",
        actor: "worker-a",
        scene: "thinking",
        targets: [],
        startedAt: 0,
        minDuration: 600,
        status: "done",
        sourceEvents: ["sub-start"],
      },
    ]);

    engine.ingest(thinking("think-after"));
    engine.ingest({
      id: "sub-after",
      kind: "SubagentStarted",
      at: 5,
      name: "worker-b",
    });
    expect(engine.tick()).toEqual([]);
  });
});

describe("coalesceLeadingSameKindAndActor", () => {
  it("merges consecutive same-kind events for main", () => {
    const pending: DomainEvent[] = [
      reading("read-1", "a.ts"),
      reading("read-2", "b.ts"),
      reading("read-3", "c.ts"),
    ];

    expect(coalesceLeadingSameKindAndActor(pending)).toEqual({
      events: pending,
      scene: "reading_file",
      targets: ["a.ts", "b.ts", "c.ts"],
    });
  });

  it("stops at a different kind", () => {
    const pending: DomainEvent[] = [
      reading("read-1", "a.ts"),
      reading("read-2", "b.ts"),
      editing("edit-1"),
    ];

    expect(coalesceLeadingSameKindAndActor(pending)).toEqual({
      events: [pending[0], pending[1]],
      scene: "reading_file",
      targets: ["a.ts", "b.ts"],
    });
  });

  it("returns null when the first event does not map to a scene", () => {
    expect(
      coalesceLeadingSameKindAndActor([
        { id: "start", kind: "SessionStarted", at: 0 },
        reading("read-1"),
      ]),
    ).toBeNull();
  });
});

describe("actor roster", () => {
  it("keeps main and adds then removes a subagent", () => {
    let roster = createActorRoster();
    expect(roster.order).toEqual(["main"]);

    roster = addActor(roster, "worker-a");
    expect(roster.order).toEqual(["main", "worker-a"]);

    roster = addActor(roster, "worker-a");
    roster = addActor(roster, "main");
    expect(roster.order).toEqual(["main", "worker-a"]);

    roster = removeActor(roster, "worker-a");
    expect(rosterHas(roster, "worker-a")).toBe(false);

    roster = removeActor(roster, "main");
    expect(roster.order).toEqual(["main"]);
  });

  it("synthesizes thinking only for a finished tool with nothing queued", () => {
    expect(
      shouldSynthesizeThinking({
        activeScene: "reading_file",
        minDurationElapsed: true,
        replacementQueued: false,
      }),
    ).toBe(true);
    expect(
      shouldSynthesizeThinking({
        activeScene: "thinking",
        minDurationElapsed: true,
        replacementQueued: false,
      }),
    ).toBe(false);
    expect(
      shouldSynthesizeThinking({
        activeScene: "running_command",
        minDurationElapsed: true,
        replacementQueued: true,
      }),
    ).toBe(false);
    expect(
      shouldSynthesizeThinking({
        activeScene: "running_command",
        minDurationElapsed: false,
        replacementQueued: false,
      }),
    ).toBe(false);
    expect(
      shouldSynthesizeThinking({
        activeScene: null,
        minDurationElapsed: true,
        replacementQueued: false,
      }),
    ).toBe(false);
  });
});
