1075. **A PR's long job takes the freest runner lane** (`pr-jobs-take-the-freest-lane`).

The four PR runner lanes (`follow-up-pr-runner-{a..d}`, invariant 963) are FIFO queues. ci.yml's `tests` and
scale-live.yml's `live` take the lane with the least work left, not a fixed one:
- A `lane` job (named `runner lane`, seconds long, in the shared short slot `follow-up-short-runner`, `actions: read` and
  nothing more) runs `scripts/runner-lane.mjs`. It reads the active pull_request runs' jobs and counts each lane's work
  left: a queued long job is its median (tests 24 min, quick 11, scale-live 24), and a running one is what is left of
  that, at least 2. It outputs the lane with the least work. A tie goes to the run number's lane.
- The lane job names a step `runner lane <x>`. That is how the next picker reads this run's lane, because the jobs API
  has no concurrency group. A run without a lane job holds its run number's lane. A run whose picker hasn't finished
  holds none: two pickers at once may pick the same lane, which just queues, as before.
- The long job's group is `needs.lane.outputs.lane || <the run number's lane>`. Any error, a low rate limit or more than
  12 active runs (every lane busy) takes the run number's lane, and the pick step never fails a run. The long job runs
  `if: !cancelled()` because the lane job is skipped on a push.
- The lane count stays four. The cap in invariant 963 is unchanged because the picker sits in the short slot. The
  required names `verify`, `scale-live` and `release-note` are unchanged.

2026-12-19, the CI-health coordinator: CI run 5075 (a draft's ~10-minute quick tests) waited from 05:51 to after 06:53Z
in lane b behind two tests jobs and a scale-live. Lane c was idle after 06:08, lane d the whole window and lane a after
06:29. A replay of 04:30–07:00Z from the jobs API: mean wait 24.7 → 20.6 min, p90 57.6 → 32.0, max 79.7 → 41.4. A
saturated burst (12-18 14:00–18:00Z, every lane busy) replays about the same either way.

Guarded by `tests/runner-lane.test.ts` (the 12-19 moment picks a free lane, not the digit's lane b; ties, older runs,
pickers still running, the fallbacks, the workflows' wiring and the lane job's permissions), `tests/runner-headroom.test.ts`
(the four slots, the lane jobs in the short slot, the cap) and `tests/scale-live-ready.test.ts` (no skipped job under a
required name).
