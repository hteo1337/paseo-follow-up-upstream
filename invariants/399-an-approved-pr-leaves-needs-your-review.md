399. **An approved PR leaves Needs your review** (`an-approved-pr-leaves-needs-your-review`). Someone else's PR asks
   the developer's review only while its review requirement isn't met: one rule, `needsYourReview` (`shared/pr-inbox.ts`,
   with `reviewMet`), read by the page's Needs your review (`sectionOf`), the sidebar's and Home's count (`reviewCount`),
   `pr_inbox` and the review requests the ranker and the daily message read (`PrInbox.reviewRequests`, invariant 373).
   It leaves once GitHub says the requirement is met (decision approved), or, on a repository with no requirement
   (decision none), once someone else approved and no change request is open; two approvals or a code owner still owed
   keep GitHub at required, so it stays. It then waits on its author: Waiting for author, "Approved by Dana", no Approve
   at rest. 2026-12-10, the developer on 2.8.0-beta.1: Needs your review listed PRs someone else had already approved,
   because the section read only the request and never the decision. Guarded by `tests/pr-approved-leaves-review.test.ts`.
