# Agent Viewer — guide for coding agents

This repository is a **pnpm monorepo** for visualizing agent activity. Work stays inside the workspace boundaries below; do not bypass packages by reaching into Cursor JSONL shapes from the UI or from domain code.

## Workspaces

| Workspace      | Path                           | Role                                                                                                          |
| -------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| Viewer app     | `apps/viewer` (`viewer`)       | Vite + React; V1 HTML/CSS swimlane timeline implementing `Renderer` (`src/timeline/`)                         |
| Domain         | `@agent-viewer/domain`         | Discriminated agent events and `canTransition` (no UI, no Cursor format)                                      |
| Cursor adapter | `@agent-viewer/adapter-cursor` | **Only** package that parses Cursor JSON/JSONL lines into domain events                                       |
| State engine   | `@agent-viewer/state-engine`   | `ingest` / `tick` queue over domain events → `SceneChange[]`; injectable `Clock`; default `minDurationMs` 600 |
| Renderer port  | `@agent-viewer/renderer-port`  | `Scene`, `SceneChange`, `Renderer.render` — public timeline contract (no React/DOM/Cursor)                    |

## Data pipeline

End-to-end flow:

```text
JSONL (Cursor CLI) → @agent-viewer/adapter-cursor → @agent-viewer/domain
                                                          ↓
                                              @agent-viewer/state-engine
                                                          ↓
                                              @agent-viewer/renderer-port (Renderer)
                                                          ↓
                                                   apps/viewer
```

- **Ingest:** Raw lines enter through `adapter-cursor`, which maps them to domain events. A valid line with an unmapped type becomes `ToolCall` (original type kept on `sourceType`). Invalid JSON is skipped. An injected logger can record both cases. Partial text deltas are collapsed before events are emitted.
- **Core:** `domain` holds the event union and `canTransition`. `state-engine` accepts events via `ingest` (order preserved), advances animation time with `tick()` using the injected `Clock`, and returns `SceneChange[]`. Options: required `clock`, optional `minDurationMs` (default **600** ms per scene). Consecutive same kind + same actor coalesce into one scene; idle gaps on an actor emit synthetic **Thinking**. **Actors:** tool/thinking/read/edit/command/tool_call events always attribute to `main`; `SubagentStarted` / `SubagentFinished` add/remove parallel lanes (`name`). Scene `status` is `active`, then `done` when superseded or session `Finished`, or `failed` on domain `Failed`.
- **Output:** `renderer-port` defines each `Scene`: `id`, `actor`, `scene` (kind string, e.g. `reading_file`), `targets`, `startedAt`, `minDuration`, `status`, `sourceEvents` (all times in ms). `SceneChange` is a full snapshot (upsert by `id`). The viewer implements `Renderer` via `createSwimlaneRenderer` in `apps/viewer/src/timeline/` and must not parse Cursor JSONL itself.
- **V2 pixel renderer:** The V2 pixel renderer lives in `apps/viewer`, implements the same `Renderer` port, and does not import the adapter.
- **V1 demo fixtures:** Prebuilt `Scene[]` JSON lives under `apps/viewer/public/fixtures/scenes/` (stems aligned to adapter JSONL: `read`, `edit-test`, `subagent`, `failed`, with the `no-partial` suffix in filenames). The fixture picker fetches `/fixtures/scenes/<stem>.scenes.json` only — no adapter imports in the viewer. Regenerate after adapter fixture changes with `pnpm run build:scene-fixtures` (Vitest runs `scripts/build-scene-fixtures.ts`; see **ADR-0008**).

## Dependency rules (hard bans)

1. **UI must not import Cursor JSON parsers.** `apps/viewer` must not depend on `@agent-viewer/adapter-cursor` or embed Cursor JSONL parsing. All Cursor-specific knowledge stays in `adapter-cursor`.
2. **`domain` must not depend on React.** `@agent-viewer/domain` must not list `react`, `react-dom`, or UI frameworks in dependencies, and must not import them.

Related boundaries (also enforced by `pnpm check:boundaries` once present): `@agent-viewer/renderer-port` stays free of React and `adapter-cursor`; only `adapter-cursor` may depend on `domain` among feature packages for parsing.

## Domain events

`@agent-viewer/domain` kinds: `SessionStarted`, `Thinking`, `ReadingFile`, `EditingFile`, `RunningCommand`, `SubagentStarted`, `SubagentFinished`, `ToolCall`, `Finished`, `Failed`. `canTransition(from, to)` is pure. `Finished` and `Failed` have no outgoing kinds.

## Agent fixtures

Redacted `stream-json` captures live in `packages/adapter-cursor/fixtures/` (`read`, `edit-test`, `subagent`, `failed`, plus a `partial` / `no-partial` pair). Adapter tests read those files only. `pnpm check:fixture-redaction` fails on `/Users/`, an API-key assignment, or a `sk-` token marker. Do not re-capture fixtures in CI. Details: `packages/adapter-cursor/fixtures/README.md`.

## Architecture decisions

Stack, package layout, viewer shell, scene contract, V1 scene fixtures, and PR review process are documented under **`docs/adr/`** (ADR-0003 package boundaries; **ADR-0007** scene contract and `createStateEngine` API; **ADR-0008** boundary-safe scene JSON build). Read accepted ADRs before changing dependencies, CI, or cross-package imports.

## State engine public API

Factory: `createStateEngine({ clock, minDurationMs? })` → `{ ingest(event), tick() }`. Depends on `@agent-viewer/domain` and `@agent-viewer/renderer-port` only (never `adapter-cursor`). Tests use `createFakeClock()` from the same package. Domain kind → `scene` string mapping is implemented in `map-event-to-scene` (e.g. `ReadingFile` → `reading_file` with path in `targets`). See ADR-0007 for actor and coalesce rules.

## Local quality commands

From the repo root after `pnpm install`: `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm check:boundaries`, `pnpm check:fixture-redaction`, `pnpm run build:scene-fixtures` (regenerates committed viewer scene JSON), `pnpm dev`. Human-oriented steps live in `README.md` when present.
