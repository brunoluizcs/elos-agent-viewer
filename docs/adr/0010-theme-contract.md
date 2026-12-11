# ADR-0010: Theme contract for maps and characters

Date: 2026-12-09

## Status

accepted

## Context

Issue #9 lets people combine a map and a character, including a personal theme under `themes/local/`, without editing TypeScript. Positions come from named Tiled points. A JSON file that outsiders will copy is a public contract: renaming a field later breaks their themes.

## Decision

Each theme is a folder with `theme.json`, validated against `apps/viewer/src/pixel/theme.schema.json` before use.

- `type` is `map` or `character`.
- Map themes require `id`, `tileSize`, `scale`, `walkSpeed`, `overflowOffset`, `collisionLayer`, `objectLayer`, and `tiledFile`. They name a Tiled `.tmj`. Station ids are `read`, `edit`, `command`, `think`, `web`, `spawn`, and `exit`. Extra slots are `<id>_2`, `<id>_3`, and so on. `icons` is optional.
- Character themes require `id`, `frameWidth`, `frameHeight`, `animations` (`idle` and `walk` for `up`, `down`, `left`, and `right`), and `variants`. They do not require `tileSize`.
- `walkSpeed` (tiles per second, default 4) and `overflowOffset` (tiles, default `{ "x": 1, "y": 0 }`) live in the theme.
- Character themes declare `idle` and `walk` in four directions. Scene-specific animation names are optional.
- Icons for known scenes live on the map theme and may override the shipped default atlas. Unknown scenes use `?`.
- `pnpm run themes:index` writes `themes/index.json` and `themes/local/index.json`. The page fetches those files. It does not list directories.
- Invalid `theme.json`, or an unusable built-in index, loads map `escritorio` and character `ninja`.

Shipped packs, copied into `themes/` as built themes: `kenney_roguelike-indoors` (office), `kenney_tiny-dungeon` (dungeon), `Ninja Adventure - Asset Pack` (character).

## Alternatives considered

- **Hardcoded office layout:** blocks personal themes. Rejected.
- **Runtime directory listing:** wider file access for the dev server. Rejected.
- **One theme file for map plus character:** the issue treats them as independent axes. Rejected.

## Consequences

- Positive: a new look is a folder plus the index script. The viewer code stays stable.
- Negative: published field names are costly to rename. A new field needs a schema default or it is a breaking change.
- Follow-ups: tavern and arena themes stay out of scope.
