125. **An unread answer is Needs you's lowest tier** (`an-unread-answer-is-needs-you-s-lowest-tier`). An answer to the
   developer's question that they haven't read (Read, Reply or Make a task by the developer) puts its workspace's row
   in Needs you at `ANSWER_TIER`, below finished turns, and is one Catch up card, last in its workstream; a question
   still asking is only the row's line ("Asking · …"), never Needs you. Only the developer's act reads it: an agent's
   `question_action` (recorded `agent:<id>`) never takes it out of Needs you, and the agent it was asked of can't act on
   it at all. Q172 C=a. Guarded by `tests/your-questions.test.ts`.
