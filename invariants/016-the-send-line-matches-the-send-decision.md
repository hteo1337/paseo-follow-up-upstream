16. **Auto-send says the truth and keeps moving** (`the-send-line-matches-the-send-decision`,
   `message-rows-say-it-once`, `a-capped-task-never-holds-the-queue`). One pure `sendDecision`
   (`shared/send-decision.ts`) decides an auto-send and writes every line about it; the engine sends exactly when it
   says send. A repair is a repair on screen (Q141): wherever the developer reads a queued or sent PR condition
   counted or named, it says "repair(s)" (`sendItems` in `shared/send-words.ts`), and "tasks" means only the agent's
   to-do list; the message an agent receives keeps its own wording. A row in the next message says only Queued or
   Sent, and the Messages strip carries when and why. A turn without an acknowledgment never blocks; only a condition sent twice unchanged, acknowledged or not,
   waits, as its own task. Guarded by `tests/send-decision.test.ts`, `tests/no-retry.test.ts`, `tests/task-rows.test.ts` and
   `tests/no-repair-copy.test.ts` ([docs/workspaces.md](docs/workspaces.md#repairs-q49-q141)).
