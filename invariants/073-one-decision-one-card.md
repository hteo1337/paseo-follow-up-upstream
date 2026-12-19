73. **One decision, one card** (`one-decision-one-card`). A task blocked on the developer makes a question card only
   when no question already asks its decision: one its ask names ("Q1: may I …?", or `update_obligation`
   `question: "Q1"`), one asked with `task` set to it, or an open one that reads the same (`findTaskCover`,
   `shared/questions.ts`). The task records that question (`coveredBy`), shows as waiting on it in Tasks, and Needs you
   shows it once; a card the task made before closes as "Already asked as Q1." An answered question keeps covering the
   task until its ask changes, so a decision the developer made is never asked again: the agent has the answer and
   moves the task (`update_obligation` says so in its `note`). Agents are told one way to ask: `ask_question` with
   `task`, then `update_obligation` blocked with `question`. 2026-11-22, Tom: "a lot of the time, 2 questions are
   created for the same thing"; 33 of 96 task-made questions on the live host repeated an `ask_question` question.
   Guarded by `tests/one-decision-one-card.test.ts` and `INVARIANTS` ([docs/workspaces.md](docs/workspaces.md)).
   **Another tool's ask counts as asked** (`other-ask-tool-counts-as-asked`): a turn whose ask already reached the
   developer through another tool (another plugin's question tool, Claude Code's AskUserQuestion) gets no turn-end
   `needs_you` nudge, from the Stop hook or the turn-end event, so the agent never restates it as a second card. An ask
   is told by its input's shape (a question with choices, `isAskInput`, `shared/ask-shape.ts`), never by a list of tool
   names; a bare `question` with no choices is a lookup. 2026-11-27, harness with a question-board plugin: 10 turn-end
   checks over 26 prompts on turns whose only ask went through that plugin. Guarded by `tests/other-ask.test.ts`.
   **An open outside ask counts as asked** at every turn end, not only the turn that asked (the hook reads the run file,
   so an ask through another plugin's catch-all or shell command counts too), and it is never also a second card: Needs
   you shows it once as "Progress Q1" ([docs/outside-runs.md](docs/outside-runs.md#what-agents-hear)). Guarded by
   `tests/outside-run-hook.test.ts`.
