488. **A stack folds its merged PRs** (`a-stack-folds-its-merged-prs`). A PR's Stack section on the Pull requests page
   (the pane, the side pane, phones) draws each run of at least `RAIL_FOLD_MIN` merged PRs as one quiet row where the
   run sits, "N merged" with the stacked glyph, between the open PRs and the trunk (`railItems`,
   `shared/pr-inbox.ts`); a press shows them inline under it ("Hide N merged" folds them again). Open PRs, their order,
   the trunk line and the header ("Stack · 1 open, 4 merged") stay as they were, and the PR on screen is never folded
   away: a merged PR opened from a link splits its run. A lone merged PR keeps its own row. 2026-12-15, the developer:
   "some PRs are in a stack with other merged PRs and it's not displayed properly, just make it the default to not show
   the merged PRs in a stack, or maybe just one and then "x more"". Guarded by `tests/stack-folds-merged.test.ts`.
