257. **A task's ask is always answerable** (`a-task-ask-is-always-answerable`). A task blocked on the developer (blocked
   with an `ask`) reaches them only as a card they can answer in Follow-up (Done for an action, options or their own
   words for a decision, Add note; `answer_question` for agents), or as the question that covers it. The card is made
   by the store, not by each write path: the worker's `Store.normalize` runs `settleTaskAsks` (`server/questions.ts`)
   on every workspace a commit changed and on every workspace at load, so older saved tasks, dormant workspaces (no
   tick observes them) and paths that never called `syncTaskQuestions` (Refine tasks, a trigger edit, a restored
   stack) are covered alike. A card made late keeps the ask's age: it is asked at the task's `blockedAt` (when it blocked
   with its current ask, set by `update_obligation`), never later than now, else now for tasks saved before that field,
   so a two-day-old ask never reads "Asked just now" or jumps Needs you's order. Needs you has no row kind without an answer in Follow-up: the bare `decision` item, drawn
   with only "Answer in chat", is gone. 2.7.0-beta.4, the developer: "why is this a thing? no way to answer in the
   plugin?". Guarded by `tests/task-ask-answerable.test.ts` and the status invariant of the same id
   ([docs/workspaces.md](docs/workspaces.md)).
