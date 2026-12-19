383. **An answered change request waits on the reviewer** (`an-answered-change-request-waits-on-the-reviewer`, which
   widens invariant 305). On the developer's own PR a change request is fix work until they answer it
   (`changeRequestAnswer`): a push after the review's commit (GitHub), a re-request of that reviewer, or their reply
   last on each of that reviewer's threads. Then no fix batch goes out, the PR row says "Waiting on <reviewer>"
   (`waitsOnReviewer`), and the Pull requests page moves it out of Returned to you (`InboxPr.answered`). GitLab's
   merge request doesn't name the commit a review was on, so there a push alone doesn't answer it; a re-request clears
   GitLab's own state. 2026-12-10, a developer's report: a PR marked Changes requested by someone else read as
   something to update while they were waiting on that reviewer. Guarded by `tests/pr-ownership.test.ts` and `INVARIANTS`.
