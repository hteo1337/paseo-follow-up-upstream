147. **One place for what Follow-up tells agents; one turn-end decision** (`one-place-for-agent-text`,
   `one-turn-end-decision`). Every word Follow-up puts in an agent's context (the workspace instructions, the role
   texts, Wait's guidance, the checks line, the polling and detached notices, the turn-end and nudge wording, the
   bridge's batch rules) lives in `shared/agent-text.mjs`; the turn-end checks (sync, `needs_you`, due tasks) are decided
   by one function, `turnEndDecision` in `shared/turn-checks.mjs`, with `isAskInput` and `pickNudges`. Both are plain JS:
   the hook and the bridge import them from the repository, and `scripts/build.mjs` inlines them (`scripts/inline.mjs`)
   into `hook-source.ts` and `mcp-source.ts`, so the copies in the data directory stay single files. No copy of a text
   or rule lives anywhere else, and nothing reads one out of another file's source. The provider never decides a check:
   the Stop hook (Claude Code, Codex) and the turn-end event (every other provider) pass the facts they can see, and
   exactly one of them acts for any agent. One delivery path: on Paseo 0.17 every provider's session text, the workspace
   instructions included, is in its system prompt (the hook adds none of it, and nothing after a compaction or resume);
   a changed workspace text reaches the agent once, in its next Follow-up tool result or the hook's next prompt. Rules
   that matter only when a field is set come in the reply of the call that sets it (invariant 208).
   One rule for "changed" (`sync-only-after-a-changing-turn`): the sync check applies only after a turn that called a
   tool that isn't Follow-up's, an ask or read-only (`readOnlyCall`: `READ_ONLY_TOOL`, a closed list: ToolSearch, Read,
   Grep and the like, or a shell call that only reads, invariant 420; the event's `changedSomething`, the hook's
   `workAt` from PostToolUse),
   or whose working tree moved since its start (the hook's tree print, which also catches a call that failed part way;
   an unreadable tree counts as moved, invariant 7). A turn that only answered in words isn't asked to sync: measured
   2026-12-05, the hook's reminder after one cost two extra model requests (the bookkeeping call and a second reply).
   The `needs_you` nudge takes the same rule (`needs-you-only-after-a-changing-turn`), plus a turn that changed only
   the developer's report (`reportChanged`): an `ask_question`, a `record_answer` or a card's answer arriving
   (`answerPrompt`), an `update_obligation` or `acknowledge_batch` (`reportCall`, any spelling), or a card the developer
   replied to (invariant 280's `"card"`). A turn of words only gets no nudge, the session text tells agents to call
   `needs_you` then only for a decision or action, never a kind=done report (`needsYouInstruction`), and the inbox keeps a still-asking card after it rather than the
   "No ask stated" fallback (`changingTurn`, `Inbox.turnEnded`). Q235, 2026-12-16, the developer: "keep the end-of-turn
   report after every turn that changed something"; measured, each nudge after a turn that changed nothing cost one
   extra model request (~5.7k weighted at a 40k context). Guarded by `tests/needs-you-changed-turn.test.ts`,
   `tests/sync-changed-turn.test.ts` and `tests/brief.test.ts` (the card stands).
   Each role's injected text, per event, has a budget (`tests/tool-budget.test.ts`). 2026-11-27: the hook's nudge checked `provider === "claude"` and the event
   skipped hook providers, so a Codex root agent was never nudged to call `needs_you`; the texts lived in the hook,
   the bridge and `shared/brief.ts`, kept equal by tests and regex reads. Guarded by `tests/turn-end-decision.test.ts`
   (every provider kind), `tests/brief.test.ts` (the installed hook on Codex), `tests/generated-sources.test.ts` and
   `tests/due-by-fact.test.ts` (the shipped hook).
