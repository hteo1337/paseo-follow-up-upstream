371. **Every Pull requests row has the row menu, and every item is an agent's too** (`prs-row-menu`). A row's ⋯, a
   right-click, the menu key or ⇧F10 and a long-press open one list, `prRowMenu` (`shared/pr-menu.ts`), drawn by
   Home's `RowMenu` (invariant 13): Open on its forge, Copy link, Send to an agent (Open workspace for a PR a tracked
   workspace owns, as the pane), and the section's others from the design's table, never its own primary. An item the
   forge can't take (`FORGE_ACTIONS`) or a surface can't serve (Dispatch off) is left out, never dead. Every item has a
   `ROW_ACTIONS` entry naming the agent tool with the same plan → confirm (Auto-merge, Mark as draft and Pick
   reviewers… are `pr_batch`, which takes `reviewers`; Send to an agent is `pr_send_to_agent`, dispatch's dry run and
   confirm) or why it needs none (opening, copying). Send to an agent only opens Dispatch's form with the PR and the
   words ("Fix review comments" on the developer's own with unresolved threads or changes requested, "Work on this PR"
   on the developer's own with nothing to fix, "Review this PR" on someone else's); it never starts anything
   itself. Copy stack copies the rail's PRs as `#N title` lines through `refOf`. Guarded by `tests/pr-menu.test.ts`
   and `tests/row-menu.test.ts`.
