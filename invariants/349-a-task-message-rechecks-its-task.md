349. **A task message rechecks its task** (`a-task-message-rechecks-its-task`). Every queued message that asks an agent to
   work a task (a repair's tasks, a scheduled task's time trigger) reads the task again when it goes, after its last
   wait (a Paseo read, the agent's running turn), never only when it was queued: a task marked Not needed, done,
   waived, moved or removed meanwhile cancels the message with why (`closedTaskReason`, `CLOSED_TASK`,
   `shared/finished.ts`), and a repair re-checks its tasks' eligibility on that fresh read too. That holds for a
   resend as well: a send that may have left (`uncertain`), once its arrival check confirms it never arrived, asks
   its channel again before the stored text goes (`Channel.beforeResend`, both channels), so a task closed since the
   first attempt cancels it there too. Who closed it is said: the developer's Not needed, an agent's confirmed
   `waive_task` (`waivedBy` `agent:<id>`, `notNeededByAgent`), or a plain waive. 2026-12-09 (#649 review): a repair
   re-read the workspace after `observe` but sent the batch's tasks unchecked, a scheduled task went out whatever the
   task's status, and an uncertain send confirmed absent resent its stored text unchecked. Guarded by
   `tests/task-message-rechecks.test.ts`.
