# ADR-0001: TypeScript + Node + Vite

Date: 2026-12-06

## Status

accepted

## Context

O Agent Viewer precisa compartilhar tipos entre domínio, adaptador, motor e UI no browser. O repositório começa vazio; a escolha de linguagem e bundler define tipagem, CI e o custo de trocar a stack depois das fixtures e do motor.

## Decision

Usar TypeScript em todos os workspaces, runtime Node para tooling/CI, e Vite como bundler/dev server do app.

## Alternatives considered

- **TypeScript + Bun**: runtime mais novo; menos maturidade no ecossistema Actions/docs do time.
- **Python (domínio) + TypeScript (UI)**: fronteira FFI/duplicação de tipos entre motor e tela.

## Consequences

- Positive: um grafo de tipos; Vitest/ESLint/tsc no mesmo monorepo.
- Negative: amarra o projeto ao ecossistema Node/npm.
- Follow-ups: configs raiz de `tsc`/Vite no kickoff (plan T1–T2, T7).
