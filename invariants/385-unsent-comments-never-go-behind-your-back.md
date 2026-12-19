385. **Unsent comments never go behind the developer's back** (`unsent-comments-never-go-behind-your-back`). A PR with
   unsent review comments is never approved without them: its row's button reads "Submit review · N" and opens the
   pane's review box, and batch Approve, `A` and `pr_batch approve` skip it with "has N comments not sent"
   (`refuseWhy`, `unsentWhy`), never sending or dropping them. Its review leaves `pr-review-drafts.json` only when sent,
   discarded, or the PR is read merged. Guarded by `tests/pr-review.test.ts`.
