252. **A person part leaves with its task** (`a-person-part-leaves-with-its-task`). `personPart` (`shared/send-decision.ts`)
   is the one reading of a part only a person can move: it is null once the task's condition is gone (`taskGone`, the
   same conditions `server/tasks.ts` `tasksFor` yields a task by, shared as `repairable`, `reviewAsks`, `addedChecks`
   and `mergedParent`), so Needs you, the Home line and counts, the next message and its review count all drop it
   together. Unknown is not gone: a PR GitHub didn't answer for keeps it. Each pass records the gone task on the answer
   (`Batch.partGone`, `settleGoneParts`, run with `settleMoot`), so a condition that comes back is new work without the
   old part. `waitingOn` is only for a person, never an agent or a report; an explicit empty `waitingOn` takes a part
   back, and an agent still in progress may restate or clear it on the batch it already answered. 2026-12-04, 2.7.0-beta.2:
   two conflict repairs acknowledged with `waitingOn` still read "Part of #N waits on a person" hours after the conflicts
   were fixed. Guarded by `tests/person-part-leaves.test.ts` and the status invariant of the same id.
