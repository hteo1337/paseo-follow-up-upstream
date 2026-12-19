963. **Follow-up's CI leaves half the runners to the owner's other repositories** (`follow-up-leaves-runner-headroom`).

The GitHub account's concurrent jobs (20) are shared by every repository of its owner, so Follow-up's CI never runs
more than half of them at once:
- Every PR job that holds a runner for minutes (ci.yml's `tests`, scale-live.yml's `live`) takes one of four slots,
  `follow-up-pr-runner-{a..d}`: job-level `concurrency` with `queue: max`, so a busy slot queues its runs in order
  instead of cancelling them. A seconds-long `lane` job in the short slot picks the slot with the least work left
  (invariant 1075, `pr-jobs-take-the-freest-lane`). When it names none, the workflow's run number's last digit picks
  the slot (it counts up by one per run, so runs round-robin; the run id clustered, 2026-12-17), because expressions
  have no arithmetic.
- The same-runner round (ci.yml's `paired`, invariant 1038.2) has one slot of its own, `follow-up-paired-runner`.
- `scale-probe` and `scale-planted` legs share two slots, `follow-up-probe-runner-{a,b}`.
- Main and release pushes run one CI and one Scale live per branch, and publish runs one at a time.
- The seconds-long checks (release-note, the watch, ci.yml's `gate`, the required `verify`, the lane pickers) share one slot, `follow-up-short-runner`. So Follow-up holds at
  most 11 of the account's 20 runners, all of them Linux, and never a macOS runner. The other repositories' jobs, macOS
  included, always have at least 9.

A new workflow that holds runners takes a slot or is counted. A draft takes the least:
- the quick verify (`npm run verify:quick`: no `test:scale`, no CLIs, no `test:install`), under the check name
  `verify (draft, quick)`;
- no release-note;
- no scale-live.

The full verify runs on `ready_for_review` and every push after it. PR scale-live waits for the `ready-to-merge` label,
which the merge captain adds. A skipped job never reports under a required check's name.

`runner-headroom.yml` checks every 15 minutes, reading only public data. When a job in another of the owner's
repositories has queued over 15 minutes, it opens or updates one issue labelled `runner-headroom`, which notifies the
owner, and closes it once nothing waits and every watched repository was read (a failed read keeps an open alert open).

2026-12-16 17:33Z: Follow-up held 15 runners with 36 runs queued across 41 open PRs, and another repository's fix waited
about an hour for a runner. That day Follow-up held all 20 runners for 56 minutes in total. Of its runner time, PR
verify was 38 %, PR scale-live 26 % and probes 16 %.

Guarded by `tests/runner-headroom.test.ts` (the slots, the cap's sum, the draft path, the watch's permissions and what
it reports) and `tests/scale-live-ready.test.ts` (no skipped job under a required name).
