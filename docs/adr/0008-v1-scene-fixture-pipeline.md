# ADR-0008: V1 scene fixture pipeline (boundary-safe)

Date: 2026-12-06

## Status

accepted

## Context

Issue #5 needs end-to-end validation: Cursor JSONL → adapter → state-engine → swimlane UI. `AGENTS.md` and ADR-0003 forbid `apps/viewer` from importing `@agent-viewer/adapter-cursor`. Putting parse logic in React would block a clean V2 Renderer swap.

## Decision

1. A TypeScript builder under `scripts/build-scene-fixtures.ts` (invoked via Vitest / `pnpm run build:scene-fixtures`, not plain `node` on `.mjs`, with relative imports into `packages/*/src`) reads redacted `packages/adapter-cursor/fixtures/*.jsonl`, parses with the adapter, drives `createStateEngine` + `createFakeClock` with an explicit tick/advance drain loop, and writes `Scene[]` JSON under `apps/viewer/public/fixtures/scenes/` (names aligned to the source fixture stem).

2. The viewer fixture picker loads only those scene JSON files and feeds them through a `Renderer` implementation (HTML/CSS swimlanes). Viewer depends on `@agent-viewer/renderer-port` (and React), not on `adapter-cursor`.

3. Pipeline correctness is covered by the script (or a small Node/Vitest check) plus UI tests on synthetic/`Scene` fixtures.

## Alternatives considered

- **Viewer imports adapter-cursor:** violates ADR-0003 / AGENTS hard ban.
- **New `packages/replay` imported by UI that wraps adapter:** still pulls Cursor knowledge into the app graph.
- **Only synthetic scenes, no JSONL-derived fixtures:** fails issue #5 “using captured fixtures” intent.

## Consequences

- Positive: boundary holds; V2 replaces swimlane Renderer only; demo uses real session shapes.
- Negative: scene JSON can drift until the script is re-run after fixture changes.
- Follow-ups: optional CI step to assert scene fixtures are fresh; V2 pixel Renderer.
