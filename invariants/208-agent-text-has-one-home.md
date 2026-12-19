208. **Each rule Follow-up tells agents has one home** (`agent-text-has-one-home`). A rule lives in exactly one of
   three places: a tool's description, only when the agent needs it to decide whether or how to call that tool (what it
   does, what each field means); the tool's reply or refusal, when it matters only once a field is set
   (`update_obligation`'s `trigger` and `communication` rules come in its reply's `note`, `fieldNotes` in
   `shared/agent-text.mjs`; ask_question's reply says how answers arrive); or the session text, only for turn-level
   behaviour (sync and `needs_you` before a turn ends, quiet bookkeeping, how batches and answers arrive) and the one-line
   "when X, call Y" triggers (a host with tool search may not show a description until the agent loads the tool). A rule
   code already enforces with a clear refusal is not said ahead of time (checklist tasks, Now with PRs, a reply without
   `replyUrl`). Parameter names and types never change for it: agents mid-flight keep working. The bytes are budgeted:
   a main agent's tool definitions as Claude Code sends them (name, description, input schema) at most
   `TOOL_BYTES.total`, no tool over `TOOL_BYTES.perTool`, no description over `TOOL_BYTES.description`, and each role's
   session text under `TEXT_BUDGET` (`tests/tool-budget.test.ts`). 2026-12-02: #474's recording harness measured
   Follow-up's 22 tools at 20.4 KB of every agent request (update_obligation 4.5 KB) beside an 8.1 KB system-prompt block
   that repeated many of the same rules; after, 16.3 KB and 3.6 KB. Guarded by `tests/tool-budget.test.ts`,
   `tests/field-notes.test.ts` (the real worker's reply) and `INVARIANTS`.
