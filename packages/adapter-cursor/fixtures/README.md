# Cursor agent fixtures

Redacted `stream-json` captures from `cursor-agent` (Grok CLI) on 2026-12-06. Tests read these files offline. Do not re-capture them in CI.

Regenerate only on purpose, from the repo root:

```bash
node scripts/capture-agent-fixtures.mjs
```

That command spends a real CLI session per file. Flags: `-p --output-format stream-json --always-approve --no-memory --disable-web-search`, with a low `--max-turns`. `read.partial.jsonl` also passes `--include-partial-messages`. Each run uses a fresh temp directory.

## Files

| File                         | Scenario                                                                                            | Partials |
| ---------------------------- | --------------------------------------------------------------------------------------------------- | -------- |
| `read.no-partial.jsonl`      | Read `note.txt` and quote it. No edits, no shell.                                                   | off      |
| `read.partial.jsonl`         | Same read prompt as `read.no-partial.jsonl`.                                                        | on       |
| `edit-test.no-partial.jsonl` | Write `hello.txt` to `ok`, then `node --test hello.test.mjs`.                                       | off      |
| `subagent.no-partial.jsonl`  | Spawn one subagent whose only job is to read `note.txt`.                                            | off      |
| `failed.no-partial.jsonl`    | `--max-turns 1` while a tool call is still required. CLI exit 1, stderr `Error: max turns reached`. | off      |

`read.partial.jsonl` and `read.no-partial.jsonl` are the partial / no-partial pair for the same task.

## What the adapter should see

- Read fixtures include a `readToolCall` (domain `ReadingFile`) and a final `result` / `success` (`Finished`).
- `edit-test.no-partial.jsonl` includes a `function` tool named `write` (`EditingFile`) and a `shellToolCall` (`RunningCommand`).
- `subagent.no-partial.jsonl` includes `spawn_subagent` started and completed (`SubagentStarted` and `SubagentFinished`). The stream does expose those events, so this is not a ToolCall fallback.
- With `--include-partial-messages`, assistant text arrives as many small `assistant` lines that carry `timestamp_ms`, then one full `assistant` message without `timestamp_ms`. `thinking` lines with `subtype` `delta` are partials too. The no-partial read capture still contains `thinking` deltas; it does not contain the assistant token fragments.

## Failed fixture terminal line

This CLI build does not write a `result` event on `stream-json` when it aborts at the turn limit. The same abort with `--output-format json` returns `type: "result"`, `subtype: "error"`, `is_error: true`, and `stopReason: "max_turn_requests"`.

Every line in `failed.no-partial.jsonl` before the last one is raw `stream-json` stdout. The last line is a **synthetic-fallback** result event in that json-format shape, with `result` set to the stderr text `max turns reached` and `syntheticFallback: true`. It is not a hand-written session.

## Redaction

Before these files were written, absolute temp working directories were rewritten to `.`, `/Users/<name>` and the home directory to `<home>`, the local username to `<user>`, leftover `/private/tmp` and `/var/folders` paths to `<tmp>`, and token-like `sk-` / API-key assignment prefixes to redaction markers. `scripts/check-fixture-redaction.mjs` fails if `/Users/`, an API-key assignment, or `sk-` remains.
