# ADR-0005: Domain event discriminated union

Date: 2026-12-06

## Status

accepted

## Context

O stub `DomainEvent { kind: string }` não expressa os passos do agente que a animação e o state-engine precisam. O formato do CLI muda; o núcleo não pode depender dele.

## Decision

Modelar eventos de domínio como união discriminada TypeScript com kinds: `SessionStarted`, `Thinking`, `ReadingFile`, `EditingFile`, `RunningCommand`, `SubagentStarted`, `SubagentFinished`, `ToolCall`, `Finished`, `Failed`, mais um helper puro de transições permitidas entre kinds.

## Alternatives considered

- **String `kind` livre**: frágil; empurra validação para runtime ad hoc.
- **Classes OOP / FSM framework**: overhead sem benefício no monorepo atual.

## Consequences

- Positive: tipagem e testes claros; adapter isola o CLI.
- Negative: precisa evoluir a união quando novos kinds estáveis aparecerem.
- Follow-ups: state-engine (#4) consome esses kinds.
