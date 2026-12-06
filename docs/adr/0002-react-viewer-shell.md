# ADR-0002: React shell for the viewer app

Date: 2026-12-06

## Status

accepted

## Context

A V1 visual é uma timeline leve (HTML/CSS/SVG); a V2 será pixel art na mesma porta `Renderer`. O shell do app precisa hospedar implementações trocáveis sem reescrever o bootstrap.

## Decision

`apps/viewer` usa Vite + React + TypeScript como shell. A porta `Renderer` permanece livre de React; a implementação visual (timeline ou pixel art) adapta-se a React na borda da UI.

## Alternatives considered

- **Vite + TypeScript vanilla (DOM/SVG)**: menos deps; composição da V2 mais trabalhosa no mesmo shell.
- **Vite + Preact**: superfície menor; ecossistema e hiring/docs menores que React neste time.

## Consequences

- Positive: shell estável; Testing Library disponível; V2 como outro implementador da porta.
- Negative: dependência React mesmo na V1 minimalista.
- Follow-ups: scaffold do app no kickoff; timeline/pixel art fora deste ADR.
