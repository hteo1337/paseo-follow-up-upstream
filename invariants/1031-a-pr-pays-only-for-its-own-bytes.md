1031. **A PR pays only for its own client bytes** (`a-pr-pays-only-for-its-own-bytes`). On a PR run,
   `tests/client-bundle-size.test.ts` builds the compiled client twice on the same runner, the merge ref and its first
   parent (the base as it is now, built from that commit's own `scripts/build-client.mjs`), and fails only when the PR
   grows it more than `GROWTH_ALLOWANCE` (`scripts/client-size.mjs`) plus what the reason files the PR itself adds
   under `tests/client-growth/` cover (`raw:` and `gzip:` lines and a sentence of why; one file per PR, so no two PRs
   edit the same line, and a merged file never covers a later PR). Main's cap, `CLIENT_BUDGET`, is judged on a push to
   main or `release/**` and at publish, never on a PR: main past it is a note on a PR and a failure on main, and one PR
   raises it to main + `CAP_HEADROOM`, never to a cap with no headroom. 2026-12-17: the check was one absolute cap every
   PR measured against a moving main; two PRs that grew the client little each failed by about 1 KB once others merged,
   and the cap line was edited by many open PRs at once ("a PR should fail only for its own growth"). Guarded by
   `tests/client-bundle-size.test.ts` (two PRs that each fit their own growth pass in either order where the old cap
   failed the second; growth past the allowance fails with the reason file to add; main's cap is a note on a PR).
