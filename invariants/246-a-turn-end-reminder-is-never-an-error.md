246. **A turn-end reminder is never an error** (`a-turn-end-reminder-is-never-an-error`). Follow-up's turn-end words
   never show to the developer as an error. Claude Code draws every Stop hook `decision: "block"` as "Stop hook error
   occurred" (its `stop-hook-error` notification, which Paseo shows under the agent's last message), so: a tracked
   agent's due tasks ride on its turn-end calls' replies (`sync_workspace`, `needs_you`: `due`, `AgentHooks.dueFor`,
   the receipt the hook and the turn-end event share), and a turn that made those calls ends with no Stop output; the
   last-resort reminder (a skipped sync or `needs_you`) continues a Claude turn through Stop's `additionalContext`
   (`stopOutput`, `server/agent-hook.mjs`), which shows nothing; Codex, whose Stop hook can only block and whose
   continuation Paseo doesn't draw, keeps the block; never twice in one turn. 2026-12-03, the developer saw the yellow
   bar under agents' last messages and asked whether it was Follow-up. Guarded by
   `tests/turn-end-not-an-error.test.ts` ([docs/hooks.md](docs/hooks.md)).
