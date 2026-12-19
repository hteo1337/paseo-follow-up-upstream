384. **A review on the description is one review, sent once** (`one-review-one-notification`). Comments on a PR's
   description wait in `pr-review-drafts.json` (per host, a text-quote selector each, `shared/pr-review.ts`) and reach
   GitHub only on Submit, as one review: its body the summary, then each quote and its words in description order
   (`reviewBody`), its verdict, and its commit pinned to the head the developer saw, so a push since refuses Approve and
   Request changes and keeps every comment. A pending review the developer started on github.com goes with it
   (`submitPullRequestReview`), never beside it. Your own PR takes Comment only, in GitHub's words. A failure keeps
   everything. The pane, the workspace PR sheet and `pr_review` run one path (`follow.pr-review-act`); an agent's is
   planned (the plan shows the exact body), audited (`agent:<id>` on its comments), quotes the description as written,
   and is refused where Review comments is Fix only or Off (invariant 245). A sent review is the developer's review at
   once: the submit records it on the PR's row (`PrInbox.reviewSent`), kept over GitHub's lagging search for
   `WRITE_KEEP_MS`, so the PR leaves Needs your review (invariant 399) and every count drops before GitHub catches up.
   2026-12-10, the developer: "select text in a PR description and comment on it right there … the comments collect as
   a review, submitted once". On a GitLab merge request the same review goes as draft notes (invariant 410). Guarded by `tests/pr-review.test.ts`
   and `tests/pr-review-leaves-review.test.ts`.
