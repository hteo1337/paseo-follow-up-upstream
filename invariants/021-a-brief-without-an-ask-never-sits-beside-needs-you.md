21. **A brief without an ask never sits beside Needs you** (`a-brief-without-an-ask-never-sits-beside-needs-you`).
   A turn that stated nothing (source none: the card's "It didn't say what it needs from you", the row's own last line or
   "See its last message"; called "No ask stated" before 2.7.3) or a done brief's "Nothing needed" is drawn only while nothing in Needs you speaks for the row;
   beside a question or an answer waiting to be sent it would say there's nothing to do. One predicate decides it,
   `briefCardShown` in `shared/brief.ts`, and what a card says comes from `briefCardAsk` on every surface, the chat's
   card included: an open brief without an ask points at what Needs you holds ("Needs you: 7 tasks ready, and 1 more",
   "Waiting on your answer to Q1"). 2026-11-22: the chat's card read "Finished · No ask stated" beside Send 7 tasks
   and Merge 3 PRs; it had its own check, for open questions only. Guarded by `tests/brief-card.test.ts`.
   **A running agent is not finished** (`a-running-agent-is-not-finished`): a finish that asked nothing (no ask in
   words, no question) is outlived by the agent's next turn, whoever started it (Follow-up's own message, another
   agent, a schedule), so a running agent's row is Working, never "Finished · No ask stated" with Sign off
   (`finishOutlived` in `liveFlag`, `shared/inbox.ts`: shown, not erased; the next turn end flags again). A finish with
   a real ask or an open question still stands. 2026-11-23 (the batch-churn renders): Follow-up's repair started the
   main agent's next turn and Home listed the workspace in Needs you as finished. A worker that starts mid-turn (a reload, an update)
   never saw the turn start, so the prompt that started it (Paseo's `lastUserMessageAt`) stands in; without it the
   same render, after a disable and enable, listed the working agent as finished again. Guarded by
   `tests/batch-churn-followups.test.ts` and `runningFinishViolations` (`shared/status-invariants.ts`).
