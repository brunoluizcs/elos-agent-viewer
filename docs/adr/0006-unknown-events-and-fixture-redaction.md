# ADR-0006: Unknown events and fixture redaction

Date: 2026-12-06

## Status

accepted

## Context

Streams reais incluem types desconhecidos e podem carregar paths/secrets. O adapter não pode derrubar o pipeline; fixtures versionadas não podem vazar dados sensíveis.

## Decision

1. JSON válido com type não mapeado → evento de domínio `ToolCall` preservando o type original em campo tipado; logger opcional injetável notifica.
2. JSON inválido → `null`, sem throw; logger opcional.
3. Fixtures em `packages/adapter-cursor/fixtures/` passam por redaction (sem `/Users/`, sem tokens óbvios) antes do commit; checker automatizado na suíte.

## Alternatives considered

- **Ignorar unknown sem ToolCall**: animação “some” eventos.
- **Falhar o parse**: quebra replay/CI quando o CLI muda.
- **Fixtures não versionadas**: perde a base de testes offline da #3.

## Consequences

- Positive: resiliência + segurança no repo.
- Negative: ToolCall pode ficar genérico demais até refinarmos mapeamentos.
- Follow-ups: expandir mapa type→kind conforme fixtures reais.
