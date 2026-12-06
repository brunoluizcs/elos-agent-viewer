# Agent Viewer — guide for coding agents

This repository is a **pnpm monorepo** for visualizing agent activity. Work stays inside the workspace boundaries below; do not bypass packages by reaching into Cursor JSONL shapes from the UI or from domain code.

## Workspaces

| Workspace      | Path                           | Role                                                                            |
| -------------- | ------------------------------ | ------------------------------------------------------------------------------- |
| Viewer app     | `apps/viewer` (`viewer`)       | Vite + React UI shell                                                           |
| Domain         | `@agent-viewer/domain`         | Discriminated agent events and `canTransition` (no UI, no Cursor format)        |
| Cursor adapter | `@agent-viewer/adapter-cursor` | **Only** package that parses Cursor JSON/JSONL lines into domain events         |
| State engine   | `@agent-viewer/state-engine`   | Scene/state logic with an **injectable** `Clock` (no wall-clock in public APIs) |
| Renderer port  | `@agent-viewer/renderer-port`  | `Renderer` contract and scene-change types (no React/DOM/Cursor)                |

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
- **Core:** `domain` holds the event union and `canTransition`; `state-engine` applies timing and scene rules using injected time.
- **Output:** The viewer implements `Renderer` from `renderer-port` and renders scene changes; it must not parse Cursor JSONL itself.

## Dependency rules (hard bans)

1. **UI must not import Cursor JSON parsers.** `apps/viewer` must not depend on `@agent-viewer/adapter-cursor` or embed Cursor JSONL parsing. All Cursor-specific knowledge stays in `adapter-cursor`.
2. **`domain` must not depend on React.** `@agent-viewer/domain` must not list `react`, `react-dom`, or UI frameworks in dependencies, and must not import them.

Related boundaries (also enforced by `pnpm check:boundaries` once present): `@agent-viewer/renderer-port` stays free of React and `adapter-cursor`; only `adapter-cursor` may depend on `domain` among feature packages for parsing.

## Domain events

`@agent-viewer/domain` kinds: `SessionStarted`, `Thinking`, `ReadingFile`, `EditingFile`, `RunningCommand`, `SubagentStarted`, `SubagentFinished`, `ToolCall`, `Finished`, `Failed`. `canTransition(from, to)` is pure. `Finished` and `Failed` have no outgoing kinds.

## Agent fixtures

Redacted `stream-json` captures live in `packages/adapter-cursor/fixtures/` (`read`, `edit-test`, `subagent`, `failed`, plus a `partial` / `no-partial` pair). Adapter tests read those files only. `pnpm check:fixture-redaction` fails on `/Users/`, an API-key assignment, or a `sk-` token marker. Do not re-capture fixtures in CI. Details: `packages/adapter-cursor/fixtures/README.md`.

## Architecture decisions

Stack, package layout, viewer shell, and PR review process are documented under **`docs/adr/`** (especially ADR-0003 for package boundaries). Read accepted ADRs before changing dependencies, CI, or cross-package imports.

## Local quality commands

From the repo root after `pnpm install`: `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm check:boundaries`, `pnpm check:fixture-redaction`, `pnpm dev`. Human-oriented steps live in `README.md` when present.
