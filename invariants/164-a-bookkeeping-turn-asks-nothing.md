164. **A bookkeeping turn asks nothing** (`a-bookkeeping-turn-asks-nothing`). A turn whose only change was an outside
   run's own file gets no sync reminder and no `needs_you` nudge, on the hook and the turn-end event alike. Told by the run
   file moving while the working tree's fingerprint stayed the same and no Follow-up tool ran (`bookkeepingTurn`,
   `treeFingerprint`, `shared/turn-checks.mjs`), never by tool names; facts that couldn't be read are never bookkeeping,
   but a run file absent at the turn's start is a fact (`RUN_ABSENT`): the turn that starts the run counts. The hook
   knows where the file would be before any run (`scopes.json` `runFile`; a path change rewrites scopes.json, since it
   isn't store state). Found by the real-agent check `scripts/check-progress-proof.mjs`. The run line
   is said only when it changes, inside its budget (`tests/tool-budget.test.ts`). Guarded by
   `tests/outside-run-hook.test.ts`.
