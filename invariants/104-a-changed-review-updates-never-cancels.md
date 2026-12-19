104. **A changed review is an update, never a cancel** (`a-changed-review-updates-never-cancels`). A sent batch whose
   item got new content on GitHub (the same review, new threads or replies: its task key still open with a new
   fingerprint) is superseded, never "No longer needed"; the next message tells the agent what moved in counts
   (`taskUpdate`, `shared/send-decision.ts`). "No longer needed" is only for an item GitHub stopped showing. A batch
   the agent answered keeps its outcome and words: a later GitHub change or the developer's Retry marks it `movedOn`
   (changed, gone, retried, duplicate), which takes it out of Needs you and the queue (`holdsQueue`, `stuckBatch`)
   and reads muted in Activity, never as a failure, with GitHub as the one that changed ("#270 changed on GitHub · the
   next message says what's new", then "sent again with what's new" once a later message carried it, `changedOnGithub`
   in `shared/activity.ts`). `acknowledge_batch` `in_progress` (the agent or its own subagent
   is on it) settles the batch without failure, and its unchanged items aren't sent again while the workspace is busy,
   for at most `IN_PROGRESS_MAX_MS` (`inProgressHolds`). A busy signal that can't clear never holds auto-sends: an
   agent in error or closed has no background work (`backgroundCount`), and other agents' work keeps a sent message
   open at most `IN_PROGRESS_MAX_MS`. State an older release left heals at start-up (`healBatches`, logged in counts
   only). 2026-11-23: in one workspace a churning review made a new message every few minutes and each sent one was
   cancelled seconds later as "No longer needed"; the agent's "already on it" showed as "The repairs didn't finish",
   Retry sent the identical items again twice, and a blocked answer held the queue. Guarded by
   `tests/review-batch-churn.test.ts`, `tests/blocked-batch-resolves.test.ts` and `INVARIANTS`.
