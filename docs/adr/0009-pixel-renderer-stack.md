# ADR-0009: Pixel renderer stack stays in the viewer

Date: 2026-12-09

## Status

accepted

## Context

Issue #9 replaces the V1 swimlane with a pixel-art view. The view needs a tile renderer and a pathfinder. ADR-0002 keeps the `Renderer` port free of React. ADR-0003 keeps `apps/viewer` as the only UI package and forbids it from importing the Cursor adapter. ADR-0007 owns `Scene` / `SceneChange`. Putting Phaser or EasyStar into `renderer-port`, `domain`, or `state-engine` would leak a view library into the core.

## Decision

Phaser 3 and EasyStar.js are dependencies of `apps/viewer` only. The pixel view implements the existing `Renderer.render(SceneChange)` port. `packages/renderer-port`, `packages/domain`, `packages/state-engine`, and `packages/adapter-cursor` do not import either library. Pathfinding and the Phaser game object sit behind small ports so unit tests do not boot WebGL.

## Alternatives considered

- **Phaser inside `renderer-port`:** the shared contract would depend on a view engine. Rejected.
- **A new `packages/pixel` workspace:** another package boundary for one app. Rejected. YAGNI.
- **Hand-rolled canvas:** more code for tilemaps the issue already assigned to Phaser. Rejected.

## Consequences

- Positive: V1 and V2 share one port. The core stays free of Phaser. Tests can fake the world port.
- Negative: `apps/viewer` gains two runtime dependencies.
- Follow-ups: none in this feature. Live WebSocket playback stays out of scope.
