136. **Checks say what they are doing** (`checks-say-what-they-are-doing`). One helper, `checksState`
   (`shared/pr-status.ts`), says what a PR's checks are doing: failed, running (a check in progress, `checksRunning`),
   not started (a required check hasn't reported and nothing runs) or passed, and every surface that describes checks
   reads it: the agent line (`shared/now.ts`), the PR row and chip, the panel's live line, the stack rail, the PR
   sheet, the brief's facts, merge holds and the agent tools' `checks` (`not_started`). A required check that hasn't
   reported, with nothing running, is never "running" or "Waiting on CI": the row says "Checks not started" and the
   agent line says nothing about CI. `checksPending` stays the merge gate only (a missing required check still blocks a
   merge; `mergeBlockers` names it "Required checks not started"). A snapshot stored before `checksRunning` reads as
   before until its next read. 2026-11-27: the panel's agent line read "Waiting on CI for #9602", an upstream fork PR
   whose required checks never start. Guarded by `tests/checks-state.test.ts` and `INVARIANTS`.
