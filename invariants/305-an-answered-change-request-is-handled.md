305. **An answered change request is handled** (`an-answered-change-request-is-handled`). A change request with no
   open thread (GitHub's `reviewDecision` CHANGES_REQUESTED) is the agent's to repair once: it stops being a repair when
   the PR's head is a commit after the one the newest change request reviewed (`pushedSinceReview`, from
   `Snapshot.changesRequested`, read from `latestReviews` for any author, a bot included), or when the agent acknowledged
   a message carrying it (`changeRequestOnly` in `reconcile`'s delivered set: settled without waiting for a newer read;
   the developer's Retry or Hand back to agent re-arms it, `taskRetries`),
   until a NEW review (a newer `submittedAt`) arrives. Its task fingerprint is that review, never the head, so the
   agent's own push doesn't make the same review new work. Open threads keep the read-after-acknowledgment rule and the
   no-progress cap. A snapshot without the review's identity (older ones) still asks, and the PR row still says
   "Changes requested". 2026-12-07: a review bot's CHANGES_REQUESTED on another org's PR stayed after the fix (new head,
   reply, 0 threads), and "Use /fix-pr for … (changes requested)" went out three times in a day, each acknowledged
   "nothing to fix". Guarded by `tests/answered-change-request.test.ts`.
