245. **Review-comment wording follows the setting** (`review-comment-wording-follows-the-setting`). Shipping PRs' Review
   comments row (first; Fix with, the command, follows it and hides under Off) holds what agents do with review
   comments, default and per repository (`reviewComments`,
   `shared/pr-workflow.ts`; agents set it with `set_pr_workflow`): Fix and reply (`reply`, the default, so an upgrade
   keeps its text byte for byte), Fix only (`fix`) or Off (`off`). Under Fix only no repair title, hook, bridge or batch
   text asks the agent to reply to or resolve a thread (`THREAD_REPLY_WORDS`); it is told to push the fix and leave every
   GitHub comment to people (`FIX_ONLY_LINE`, one home in `shared/agent-text.mjs`). Under Off Follow-up makes no
   review-comment repair at all (`tasksFor`), and the threads stay on the PR row for people. A workspace whose
   repositories differ gets the strictest text (`workspaceReviewComments`). 2026-12-03: some teams want every GitHub
   review comment human-written, and the only knob was which command fixes them. Guarded by
   `tests/review-comments.test.ts`.
