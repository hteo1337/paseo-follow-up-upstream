54. **A batch's Needs-you item leaves once nothing it asked for applies; a human-only outcome is a human item**
   (`a-batch-item-leaves-once-nothing-applies`, `a-human-only-outcome-is-a-human-item`). Every refresh re-checks a
   blocked or unconfirmed repair batch against the PRs as they are now, the same rule a queued batch follows: once no
   task's condition still applies (every PR merged or closed, or each condition's fingerprint gone: the review
   dismissed or replaced, checks passing, the conflict resolved) it settles with the reason and leaves Needs you, an
   answered one keeping its outcome (invariant 104)
   (`settleMoot` in `server/engine.ts`, `stillApplies` in `shared/send-decision.ts`). A PR GitHub didn't answer for
   still applies. Start-up runs the same pass over every tracked workspace, dormant ones included. An agent outcome
   only a person can move (`acknowledge_batch` blocked with `humanOnly`: a stale review only its reviewer can change,
   missing access) is never "The tasks didn't finish": its conditions wait as the developer's `person` tasks, a PR
   item with Ask for re-review and Hand back to agent (both agent tools: `add_reviewers`, `retry_batch` with `task`), not
   re-sent and not holding the queue. 2026-11-18, Tom on 2.2.0: Needs you showed "The tasks didn't finish" with Open
   main agent for a review the agent said only the reviewer could clear, still there two hours after the PR merged.
   **A person part is a person item** (`a-person-part-is-a-person-item`): when only part of it waits on a person, the
   agent names that part in `acknowledge_batch` `waitingOn` with any outcome; the agent's latest answer for the task
   decides (`personPart`, `shared/send-decision.ts`, keyed by the task so review churn keeps it), Needs you shows it as a
   person item (Open #N first, then Hand back to agent) on its quiet "N waiting on others" line, uncounted (invariant
   320, which supersedes the old "headlines the row like any other"), and later messages for
   that task tell the agent to leave it and count only the threads it acts on. An `in_progress` answer without
   `waitingOn` carries the part over ("already on it" isn't "nothing waits on a person"). 2026-11-23 (the
   batch-churn renders): the agent said one thread needed the reviewer's call, and the update after the review changed
   asked it to fix every thread again, with nothing in Needs you.
   Guarded by `tests/blocked-batch-resolves.test.ts`, `tests/review-batch-churn.test.ts` and `INVARIANTS`.
   A person part leaves with its task (invariant 252).
