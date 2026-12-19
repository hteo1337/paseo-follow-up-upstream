961. **A full read never bursts** (`a-full-read-never-bursts`). A merged PR with a known status is never read in full
   again, a Refresh included (opening a workspace sends one, invariant 150); its deploy status comes from the deploy
   check, not from that read. A closed one is checked in the probe on its workspace's Refresh and read in full only when
   GitHub says it's open again. Hot, watched and open PRs are read at once, never behind a cap. Every other full read
   (a never-read PR, a reopened one), whatever starts it (the timer, the safety read, `SAFETY_READ_MS` unchanged, a
   Refresh, Done), fits in what's left of `FULL_READ_SHARE` (5 %) of the account's limit in any `FULL_READ_WINDOW_MS`
   (5 minutes) after the open PRs' reads; the rest keep their last answer without an error, and the ones asked for fresh
   stay owed (`Github.owed`, up to `OWED_MAX_MS`) and are read on the next ticks. The cost per PR comes from each
   answer's `rateLimit.cost`. 2026-12-16 live: opening one workspace that tracked about 1000 PRs, 926 of them merged,
   read all of them in full at once, close to half a counter in two minutes, several times a day, and one of GitHub's
   counters for the account ran out; asked for as "one trigger must not spend more than a set share of a counter in a
   short window ... the safety read stays", then in review: "Opening a panel or a Refresh should not re-read final
   merged PRs at all ... Hot, watched and open PRs must never wait behind the cap." Live then: at most 55 open PRs in a
   workspace, a full read about 2 points a PR (23-31 a 15-PR query). Guarded by `tests/full-read-burst.test.ts`
   (including 20 open PRs at 28 points each, all read on the first pass).
