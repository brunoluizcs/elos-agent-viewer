# ADR-0007: Scene contract and state-engine API

Date: 2026-12-06

## Status

accepted

## Context

Issue #4 needs a stable scene timeline for V1 swimlanes and V2 pixel art. The kickoff left `SceneChange` as `{ sceneId }` and `createStateEngine` as a clock-only stub. Without a shared contract on `renderer-port`, the viewer would couple to engine internals or Cursor shapes.

## Decision

1. **`@agent-viewer/renderer-port`** owns the public `Scene` / `SceneChange` types and `Renderer.render(change)`. A `Scene` includes: `id`, `actor`, `scene`, `targets`, `startedAt`, `minDuration`, `status` (`active` | `done` | `failed`), `sourceEvents`. Time fields are milliseconds. `SceneChange` carries a full `Scene` snapshot (upsert by `id`); terminal updates use `status` `done` or `failed`.

2. **`@agent-viewer/state-engine`** depends on `@agent-viewer/domain` and `@agent-viewer/renderer-port`. Public API: `createStateEngine({ clock, minDurationMs? })` with default `minDurationMs = 600`; `ingest(DomainEvent)`; `tick(): SceneChange[]` (and optional subscribe). No wall clock. No React. Callers feed `Renderer`.

3. **Actors:** always `main` for tool/thinking/read/edit/command/tool_call events (domain has no per-event actor id). `SubagentStarted` / `SubagentFinished` add/remove actor lanes; open subagents get Thinking until finished.

4. **Queue rules:** coalesce consecutive same domain kind + same actor into one scene; enforce min duration via injected clock; idle gaps on an actor become Thinking.

## Alternatives considered

- **Scene types only in state-engine:** UI imports the motor package; weakens DIP for V2.
- **Inject Renderer into the engine:** harder unit tests; pushes callback identity into the core.
- **Attribute tool events to the sole open subagent:** heuristic; wrong with parallel subagents; deferred until domain carries actor id.

## Consequences

- Positive: V1/V2 share one port; engine tests stay deterministic; ADR-0003 boundaries hold.
- Negative: subagent lanes lack tool detail until domain grows an actor field.
- Follow-ups: issue #5 implements Renderer; optional domain `actorId` later.
