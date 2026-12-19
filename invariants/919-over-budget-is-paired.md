919. **A PR over a scale budget is judged once on its own runner** (`over-budget-is-paired`).
   In PR CI, a `test:scale` idle or peak reading over its budget doesn't fail verify by itself: scale-check writes the
   leg to `SCALE_PAIRED_FALLBACK`, and the next step (`scripts/scale-paired.mjs`) builds the base on the same
   runner (`pairedBase`: a PR's merge ref's first parent; a push to main or `release/**`, a one-parent squash or
   cherry-pick, the branch's tip before the push, a new release branch's stable tag, or `HEAD^`; never the commit
   itself: a base equal to the head fails the round with a line saying why) and reads base, head, base, head, all fresh (verify's own reading started the round for reading high, so it never enters the mean): `PAIRS` pairs, one round, no retries, only the leg that was
   over. It fails when the mean head − base step is over `PAIRED_IDLE_LIMIT_MB` / `PAIRED_PEAK_LIMIT_MB` (3 same-runner
   SDs, `tests/fixtures/ci-capped-runs.txt`) or when too few pairs could be read. Pairs that disagree read more
   (`pairs-that-disagree-read-more`): when the first two differ by more than `PAIR_SPLIT_*_MB` (3 SDs of a difference
   of two same-runner pair differences), or their mean sits within `CLOSE_SDS` (2) of its SDs under the limit, the same
   round reads two more pairs, up to `SPLIT_PAIRS` (4), against the limit scaled to their mean's SD (× √(2 / n)), and
   fails when their median is over it, or their mean is with a second pair over it too: one wild read never decides,
   the pairs never have to agree, and a step on only half the runs still fails. The extra pairs are read one at a time, and the round stops after the third when the fourth can't change any leg's verdict (`moreSettled`, invariant 1038): the verdict only moves toward over as one more pair reads higher, so a fourth pair at −∞ and at +∞, and none at all, agreeing means every fourth pair gives the same verdict. False-pass and false-fail rates are unchanged; it saves two reads (~16 to 25 min) on the rounds it settles (#1024's: +3, +2, −11). A narrower close band would read more less often but passes real steps (2026-12-17, same-runner SD 4.63: +10 caught 92.6 % → 87.8 % at `CLOSE_SDS` 1), so the band stays. The peak leg compares each read's cold-start mean (`roundPeakMb`,
   `round-peak-is-the-cold-start-mean`), and its limit comes from real same-runner reads
   (`tests/fixtures/ci-round-peaks.txt`: CI's own rounds and the planted plain reads, SD 2.56, limit 7.7): main's
   cold starts read in two groups ~10 MB apart since 12-16, so the median of five jumped between them. 2026-12-17:
   #965 (job 154155207775) and #1010 (wording only, job 154206874973) failed on peak pairs +11/+0 and +11/+1 against
   4.3; on the planted run 49859120441, +10 is caught on 4 of 4 runners and plain on none. The check says in plain words the
   budget, the reading and, after the round, the step in MB (`budgetLine`, `pairedLine`). Local runs and the publish
   gate keep the plain budget. A creep under the paired limit, PR after PR, is scale-drift's: main is judged against
   the absolute `CI_IDLE_P50_MB` and `CI_PEAK_P50_MB`, never a base. 2026-12-16, the orchestrator: "(1) one paired
   round only, no retry loops, and only the over-budget leg runs it; (2) the check output says in plain words the
   budget, the measured value and, on fallback, the paired step in MB". Guarded by `tests/scale-paired.test.ts`
   (runner noise passes, planted steps fail, too few pairs fail, pairs that split or read close read more, judged by median and mean, CI's real rounds pass and the planted +10 fails,
   a consistent or intermittent step still fails, plain-words lines, creep turns drift red, CI wiring).
   **Trees prepared alike** (`trees-prepared-alike`, 2026-12-19): both trees are fresh worktrees under the same temp dir,
   each read after its own npm ci (`pairedTrees` in `scripts/paired-base.mjs`); the round never reads the CI checkout.
   #1072's round (a scripts-only change) read the head from the checkout: its reads set up 3 to 5 min slower than the
   base's, showed idle daemon requests and a state write the base's never did, and read +6 and +9 MB of idle, a step
   from the trees, not the change. Each reading keeps its duration (`readS`), so a round shows an uneven setup. Guarded
   by `tests/scale-paired-base-broken.test.ts`.
