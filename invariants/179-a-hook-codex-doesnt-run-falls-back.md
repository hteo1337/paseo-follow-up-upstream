179. **A hook Codex doesn't run falls back** (`a-hook-codex-doesnt-run-falls-back`). Codex runs a `hooks.json` hook only
   after the developer reviews it in its `/hooks`, and skips one never reviewed or changed since, silently. Whether
   Codex runs Follow-up's hooks comes from Codex itself (`hooks/list` through a short-lived `codex app-server`,
   `server/codex-hooks.ts`), never from Follow-up re-deriving Codex's hash or reading its config, asked only when a
   Codex session opens, a Codex turn starts or setup's checks run with Codex on, and its hook files changed. While Codex won't run the Stop hook, `providerCaps` gives Codex
   `turnEnd: "event"`, so its agents get the sync reminder, the `needs_you` nudge and due tasks from the turn-end event,
   and exactly one of the two acts; the session open asks too, and where the system prompt can't carry the instructions
   (Paseo before 0.17) the first turn-end message carries them once (not a tool: Codex shows a model its MCP tools only
   when it searches for one). The Codex home is the one Codex agents
   use (Paseo's provider settings, else the worker's), and Follow-up installs its hooks there. The checks step says it
   once, in a "Codex hooks" row naming `/hooks`. 2026-11-29
   harness run (Codex 0.167, a fresh login): none of Follow-up's four hooks ran and the agent's turns ended with no
   turn-end check. Guarded by `tests/codex-hooks-unreviewed.test.ts` ([docs/hooks.md](docs/hooks.md#when-codex-doesnt-run-the-hooks)).
