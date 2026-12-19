367. **An answered Done check is never a failed delivery** (`an-answered-done-check-is-never-a-failed-delivery`). The
   main agent's answer to the Done check, `completed` or `blocked`, settles it `completed` with `doneCheckOutcome`
   `acknowledged` (`Engine.acknowledge`): every surface reads Done not declared with the agent's reason and offers
   Ask again, never "The Done check didn't go through" with Retry, and no answered check holds the queue. Once new
   work is recorded the completion condition changes and the line leaves; the answer stays in Activity. A check is
   blocked only when its acknowledgment was refused. `healBatches` turns a blocked answer an earlier release stored
   into an answered check at start-up. The Done check's guidance (`acknowledge_batch`, the batch instructions) says to
   answer "checked, not finished" `completed` with what remains, recorded as tasks. #659: three Retries resent the same
   check to the same answer. Guarded by `tests/done-check.test.ts` and `shared/status-invariants.ts`.
