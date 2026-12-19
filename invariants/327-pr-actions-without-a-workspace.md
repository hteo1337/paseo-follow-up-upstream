327. **PR actions work without a workspace** (`pr-actions-without-a-workspace`). Every action on the page (Approve,
   Merge, Auto-merge and its Undo, Add reviewers, Ready for review and Back to draft), from a row, the pane, the batch bar
   or an agent's `pr_batch`, goes through one path, `follow.pr-batch`: a PR a tracked workspace owns goes through that
   workspace's PR actions (`PrActions.prepare` and `confirm`, `requestReviewers`), any other through the page's own
   inventory (`PrActions.inboxAct`). Each run is pinned to the head the row showed: it reads the PR fresh first and a push
   since refuses it ("New commits on #N since you looked"), and Approve sends that head as the review's `commit_id`.
   Merges in a stack run base first (`batchPlan`), and a PR the developer can't merge is refused up front, never
   offered (invariant 8). Guarded by `tests/pr-inbox-server.test.ts` and `tests/pr-inbox.test.ts`.
