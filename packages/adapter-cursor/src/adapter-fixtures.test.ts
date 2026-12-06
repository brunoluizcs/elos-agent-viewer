import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { DOMAIN_EVENT_KINDS } from "@agent-viewer/domain";

import { parseCursorJsonl } from "./parse-cursor-jsonl.js";

const fixturesDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../fixtures",
);

const FIXTURES = [
  "read.no-partial.jsonl",
  "read.partial.jsonl",
  "edit-test.no-partial.jsonl",
  "subagent.no-partial.jsonl",
  "failed.no-partial.jsonl",
] as const;

function load(name: (typeof FIXTURES)[number]) {
  return parseCursorJsonl(readFileSync(path.join(fixturesDir, name), "utf8"));
}

describe("adapter fixtures", () => {
  it.each(FIXTURES)("parses %s into domain events without a CLI", (name) => {
    const events = load(name);

    expect(events.length).toBeGreaterThan(0);
    for (const event of events) {
      expect(DOMAIN_EVENT_KINDS).toContain(event.kind);
    }
  });

  it("ends the failed capture on Failed", () => {
    const events = load("failed.no-partial.jsonl");

    expect(events.at(-1)?.kind).toBe("Failed");
  });

  it("maps the edit-test capture to an edit and a command", () => {
    const kinds = load("edit-test.no-partial.jsonl").map((event) => event.kind);

    expect(kinds).toContain("EditingFile");
    expect(kinds).toContain("RunningCommand");
  });

  it("maps the subagent capture to start and finish", () => {
    const kinds = load("subagent.no-partial.jsonl").map((event) => event.kind);

    expect(kinds).toContain("SubagentStarted");
    expect(kinds).toContain("SubagentFinished");
  });

  it("maps both read captures to ReadingFile", () => {
    expect(load("read.no-partial.jsonl").map((event) => event.kind)).toContain(
      "ReadingFile",
    );
    expect(load("read.partial.jsonl").map((event) => event.kind)).toContain(
      "ReadingFile",
    );
  });
});
