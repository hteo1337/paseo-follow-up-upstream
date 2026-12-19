139. **Each agent gets its role's tools** (`agent-tools-by-role`). Which tools a session lists is one table,
   `ROLE_TOOLS` in `server/mcp.mjs`, read by the native attach (`attachableTools`, `availableTools`), the stdio bridge
   and the CLI: a role lists what it uses every turn, and every other action stays reachable through `find_action`
   (find it, with its input) and `run_action` (run it on its own path), so agent parity (invariant 3) holds without
   listing ~100 schemas. A tool Follow-up's own text tells a role to use (system prompt, hook text, the Stop and
   turn-end texts, batch instructions, the Overseer's prompt) is one that role lists, or an action it can run through
   `run_action`; action names in that text stay bare, never `follow_<action>`. `run_action`'s errors name the action and
   say how to find it. 2026-11-27, isolated harness (Paseo 0.17.6, Follow-up 2.6.0-beta.2): one agent was offered all
   121 `follow_*` and 3 `wait_*` tools, ~23k tokens of schema; a main agent listed 117 (≈22.1k tokens), an untracked
   one 101 (≈17.7k), the Overseer 107 (≈18.6k). Now 21 (≈5.8k), 5 (≈1.4k) and 11 (≈2.3k); a native root session lists
   22. Guarded by `tests/tool-budget.test.ts` (each role's token budget, the lookup, run_action's errors, and a scan of
   each role's session text for tools it doesn't list).
