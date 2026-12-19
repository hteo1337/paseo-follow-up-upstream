955. **A GitHub bucket is its lowest counter still running** (`a-bucket-is-its-lowest-counter`). GitHub can charge one
   bucket on several counters at once, each with its own reset, and every answer reports only the counter it was
   charged to. So no single answer, and no single `gh api rate_limit` read, is the bucket. Each counter is kept by its
   reset (its `remaining` only falls until then, so a late answer never raises it) and dropped once that reset passes
   (`noteCounter`, `lowestCounter` in `shared/poll.ts`). Settings' "left" line, the low/reserve/critical tier, the
   request holds (`GithubUsage.held`, invariant 439) and the PR poller's budget (`Github.budget`, `waitUntil`, the tier
   that skips background reads) all read the lowest counter still running. A refusal for the limit is a counter at zero
   beside the others, and every counter is saved and read back after a restart. Resets within a minute are one counter
   (`COUNTER_SAME_RESET_MS`), and a bucket keeps at most `MAX_COUNTERS` (`capCounters`, dropping the fullest, never the newest or the lowest): a reply
   with no reset gets a guessed one, so without the cap every such reply added a counter that ran for an hour (seen in
   #955's own scale-live run, one counter per fake-GitHub reply). 2026-12-16 live: one account's GraphQL
   answers alternated between resets six minutes apart (3,523 and 4,595 left within seconds), so the tier could read the
   fuller counter while the other ran low; asked for as "the tier can read the fuller counter while the other one runs
   low. Keep each counter by its reset time and drop it once its reset passes." Guarded by
   `tests/github-budget-counters.test.ts`.
