# ADR-0004: Two-stage PR review (deterministic then LLM)

Date: 2026-12-06

## Status

accepted

## Context

A issue de kickoff exige review de PR com comentários inline, resumo, approve/request changes, secret `CURSOR_API_KEY`, e duas etapas: scripts determinísticos e agente LLM, sem o LLM reexecutar os scripts já rodados.

## Decision

GitHub Action em PRs com dois jobs encadeados:

1. Job determinístico: ESLint, Prettier check, Vitest, `tsc --noEmit`. Publica summary/artifact.
2. Job LLM: invoca `cursor-agent` (ou equivalente) com `CURSOR_API_KEY`, lê o artifact/summary do job 1, não reexecuta aqueles checks, comenta inline, emite resumo, approve se zero achados graves, request changes se houver grave.

Grave = bug/regressão, quebra de arquitetura (UI→Cursor JSON ou domain→React), secret vazado, ou teste/CI mentindo. Nits não bloqueiam.

## Alternatives considered

- **Action única misturando script+LLM**: difícil garantir que o LLM não rerode checks; falhas misturadas.
- **Só LLM**: perde gate determinístico reproduzível.
- **Bugbot/produto externo**: foge do contrato explícito com `CURSOR_API_KEY` e política de gravidade do repo.

## Consequences

- Positive: secret só no Actions; gate duro separado do juízo do LLM.
- Negative: custo/latência de chamada ao agente por PR; risco de falso positivo na classificação “grave”.
- Follow-ups: prompt versionado no repo; não chamar a API nos testes unitários do kickoff.
