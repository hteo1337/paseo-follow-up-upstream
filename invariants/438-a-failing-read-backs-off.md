438. **A failing read backs off** (`a-failing-read-backs-off`, `the-deploy-check-reads-no-diff`,
   `github-limits-rest-per-bucket`). No read that runs on a tick is retried on every tick after it fails: it rests per
   key with a growing delay (`ReadBackoff`, `server/read-backoff.ts`: 1 minute doubling to 30, at least until a GitHub
   limit's reset), as the deploy check's ancestry compare, its fleet read (first retry 15 s) and the branch-rules
   fallback do. The deploy check asks only for what decides "is the merge in production": the compare from production
   to the merge, one commit a page, whose diff is empty once deployed, never a diff that grows with every later merge.
   GitHub's limits rest per (token, bucket) (`bucketOf` in `server/github-api.ts`): a spent REST core never blocks
   GraphQL or search on that token, nor the reverse; a secondary limit rests all of them. With a read on screen, a limit
   shows that read and when GitHub resets (the PR pane's `limitedUntil`), never an error. 2026-12-13 live: the compare
   (merge to production) answered bodies over the 4 MB read limit, the failure wasn't kept, and the 15 s tick asked
   again: 12,752 failed reads in 2 h 20 min spent the account's REST budget, and the token-wide rest then failed the
   pane's GraphQL reads with "rate limit exceeded". Guarded by `tests/deploy-check-leak.test.ts`,
   `tests/github-rate-limit.test.ts` and `tests/pr-inbox-server.test.ts` ([docs/prs.md](docs/prs.md)).
