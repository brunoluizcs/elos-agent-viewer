# ADR-0003: pnpm monorepo with clean-architecture packages

Date: 2026-12-06

## Status

accepted

## Context

O produto separa Cursor JSONL, eventos de domínio, motor de cenas e renderização. Sem boundaries físicas, a UI tende a importar o formato do CLI e o domínio a puxar React, impedindo trocar a V1 pela V2 sem reescrever o núcleo.

## Decision

Monorepo pnpm com workspaces:

- `apps/viewer` — UI shell
- `packages/domain` — eventos/tipos de domínio (sem React/DOM/Cursor)
- `packages/adapter-cursor` — única borda que conhece JSON/JSONL do Cursor
- `packages/state-engine` — motor com clock injetável
- `packages/renderer-port` — contrato `Renderer` / mudanças de cena (sem React/DOM/Cursor)

Regras: UI não importa parsers Cursor; `domain` e `renderer-port` não dependem de React nem de `adapter-cursor`.

## Alternatives considered

- **Repo único com pastas `src/domain|…`**: boundaries só por convenção; mais fáceis de violar.
- **Monorepo só `apps/viewer` + `packages/core`**: agrupa adapter/motor/porta; enfraquece DIP e testes isolados.

## Consequences

- Positive: SOLID/DIP enforçáveis por package; testes Node nos packages sem DOM.
- Negative: mais `package.json`/tsconfigs no kickoff.
- Follow-ups: script/teste de boundaries; ADRs de domínio/motor nas issues #3–#4.
