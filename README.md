# Agent Viewer

Agent Viewer is a pnpm TypeScript monorepo for replaying and visualizing Cursor agent sessions. JSONL logs flow through `adapter-cursor` into `domain` and `state-engine`, then to a `Renderer` port implemented by the Vite + React app in `apps/viewer`. This repository is the kickoff scaffold: packages, quality tooling, and docs—not the full timeline or live capture pipeline yet.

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

## Tests

```bash
pnpm test
```

## Quality checks

| Command                 | What it does                                                       |
| ----------------------- | ------------------------------------------------------------------ |
| `pnpm lint`             | ESLint across apps and packages                                    |
| `pnpm format:check`     | Prettier check (no writes)                                         |
| `pnpm typecheck`        | `tsc --noEmit` in each workspace that defines a `typecheck` script |
| `pnpm check:boundaries` | Package import rules (`scripts/check-package-boundaries.mjs`)      |

Run the usual local gate before opening a PR:

```bash
pnpm lint && pnpm format:check && pnpm typecheck && pnpm test && pnpm check:boundaries
```

## Architecture and decisions

- **[AGENTS.md](./AGENTS.md)** — workspace layout, data pipeline, and import rules for coding agents.
- **[Architecture Decision Records](./docs/adr/)** — stack and process choices:
  - [ADR-0001: TypeScript, Node, and Vite](./docs/adr/0001-typescript-node-vite.md)
  - [ADR-0002: React viewer shell](./docs/adr/0002-react-viewer-shell.md)
  - [ADR-0003: pnpm clean-architecture packages](./docs/adr/0003-pnpm-clean-architecture-packages.md)
  - [ADR-0004: Two-stage PR review](./docs/adr/0004-two-stage-pr-review.md)
