# Agent Viewer

Agent Viewer is a pnpm TypeScript monorepo for replaying and visualizing Cursor agent sessions. JSONL logs flow through `adapter-cursor` into `domain`, through `state-engine` (`ingest` / `tick` with injectable clock and min scene duration), then to typed **`SceneChange`** snapshots on the `Renderer` port (see [ADR-0007](./docs/adr/0007-scene-contract-and-state-engine.md)). The Vite + React app in `apps/viewer` implements that port as a V1 HTML/CSS swimlane timeline (fixture picker, lanes per actor, colored blocks, detail panel, legend). The UI loads prebuilt scene JSON from `apps/viewer/public/fixtures/scenes/` — it does **not** import `adapter-cursor`; see [ADR-0008](./docs/adr/0008-v1-scene-fixture-pipeline.md).

Domain events are a discriminated union: `SessionStarted`, `Thinking`, `ReadingFile`, `EditingFile`, `RunningCommand`, `SubagentStarted`, `SubagentFinished`, `ToolCall`, `Finished`, and `Failed`. `canTransition` reports which kind may follow another. Redacted CLI captures used by adapter tests live in `packages/adapter-cursor/fixtures/`.

## Prerequisites

- [Node.js](https://nodejs.org/) 20 or newer (see `.nvmrc`)
- [pnpm](https://pnpm.io/) 9 (see `packageManager` in `package.json`)

## Setup

From the repository root:

```bash
pnpm install
```

## Development

Start the viewer dev server (Vite):

```bash
pnpm dev
```

Open the viewer, pick a fixture (`read`, `edit-test`, `subagent`, or `failed`), and inspect swimlanes. Scene JSON is served from `public/fixtures/scenes/`.

After changing adapter JSONL under `packages/adapter-cursor/fixtures/`, regenerate viewer scenes:

```bash
pnpm run build:scene-fixtures
```

Commit updated `*.scenes.json` files when fixture captures change.

## Tests

```bash
pnpm test
```

## Quality checks

| Command                         | What it does                                                                                             |
| ------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `pnpm lint`                     | ESLint across apps and packages                                                                          |
| `pnpm format:check`             | Prettier check (no writes)                                                                               |
| `pnpm typecheck`                | `tsc --noEmit` in each workspace that defines a `typecheck` script                                       |
| `pnpm check:boundaries`         | Package import rules (`scripts/check-package-boundaries.mjs`)                                            |
| `pnpm check:fixture-redaction`  | Reject `/Users/`, API-key assignments, and `sk-` markers in `packages/adapter-cursor/fixtures/`          |
| `pnpm run build:scene-fixtures` | Adapter JSONL → state-engine → `apps/viewer/public/fixtures/scenes/*.scenes.json` (Vitest; see ADR-0008) |

Run the usual local gate before opening a PR:

```bash
pnpm lint && pnpm format:check && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:fixture-redaction
```

## Architecture and decisions

- **[AGENTS.md](./AGENTS.md)** — workspace layout, data pipeline, and import rules for coding agents.
- **[Architecture Decision Records](./docs/adr/)** — stack and process choices:
  - [ADR-0001: TypeScript, Node, and Vite](./docs/adr/0001-typescript-node-vite.md)
  - [ADR-0002: React viewer shell](./docs/adr/0002-react-viewer-shell.md)
  - [ADR-0003: pnpm clean-architecture packages](./docs/adr/0003-pnpm-clean-architecture-packages.md)
  - [ADR-0004: Two-stage PR review](./docs/adr/0004-two-stage-pr-review.md)
  - [ADR-0005: Domain event discriminated union](./docs/adr/0005-domain-event-model.md)
  - [ADR-0006: Unknown events and fixture redaction](./docs/adr/0006-unknown-events-and-fixture-redaction.md)
  - [ADR-0007: Scene contract and state-engine API](./docs/adr/0007-scene-contract-and-state-engine.md)
  - [ADR-0008: V1 scene fixture pipeline (boundary-safe)](./docs/adr/0008-v1-scene-fixture-pipeline.md)
