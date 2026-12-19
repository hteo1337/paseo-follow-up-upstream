1003. **A stack reads as one, grouped or not** (`prs-group-by-stack`). On the Pull requests page, Group by stack (the
   header's switch, the `prs_group` view choice, kept per developer as invariant 500 keeps every view choice) draws every
   stack with two or more open PRs as one card (`groupByStack`, `shared/pr-stacks.ts`): its PRs head at the top and the
   next to merge at the bottom by its trunk, its merged PRs folded (invariant 488), the page's own rows with everything
   their section gave them, one Merge for the ready run from the base (`stackMergeLabel`) and Copy stack on the card,
   and "Next to merge #N" with that PR's own word saying what holds it. A stack has one name everywhere (`stackLabel`):
   the name its agent registered, else its branches' shared prefix, else its bottom PR's title; its rows leave out the
   repository the card's header names. Grouped, the one-line index counts the cards as one entry ("Stacks 7"). No PR is drawn twice: a grouped stack's rows,
   merged ones too, leave the built-in sections, which keep the standalone PRs plain; All and custom sections stay as
   they were. Not grouped, a stack sits head first in its section (the same order), each of its rows joins the stacked
   rows beside it on a rail (`railLinks`), and its place ("2/3") names its stack and neighbours on hover (`stackTip`).
   Stacks are base→head chains among the listed PRs (`stacksOf`), so Graphite and plain GitHub stacks read the same,
   in every repository on the page. 2026-12-17, the developer: "can you do an option to group pull requests in the PRs
   page by PR stacks? Make it the best UI I've seen" and "I want to also easily know which PRs belong to a stack".
   Guarded by `tests/pr-stacks.test.ts` and `tests/pr-inbox.test.ts`.
