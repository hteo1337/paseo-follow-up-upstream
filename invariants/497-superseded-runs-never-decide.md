497. **Only the newest run of each check on a head decides it** (`superseded-runs-never-decide`). A superseded run,
   or one a newer run cancelled, never shows as failed and never ends a wait. GitHub keeps every run on a commit: a PR
   opened with `gh pr create --label X` gets a run from `opened` and one from `labeled`, and a re-run or another push
   event adds more, each reporting its checks under the same names. Every reader of a head's checks (`parsePr` for
   `wait_for_checks`, rows, cards and repairs; the Pull requests page's rows and facts; Rerun failed checks; GitLab's
   `checksOf`) keeps one entry per check first, the newest by id, then start time (a queued run beats a finished
   one), then list order (`latestChecks`, `shared/latest-checks.ts`); a commit status and a check run never replace
   each other. The probe's check counts still include old runs: they only decide whether to read in full. Follow-up's
   own CI cancels a PR's older run (`concurrency` in `.github/workflows/ci.yml`); push runs on main and `release/**`
   share one group per branch, so a started run always finishes and a newer push replaces only the run still queued
   (`superseded-push-runs-never-queue`), and `--drift` never counts such a cancelled run (`runCountsForReadings`).
   2026-12-15: six PRs opened with a label each had a failed release-note check from the unlabeled run, and
   `wait_for_checks` reported "1 check failed: verify" while the real run was still queued. The same day a group per
   push run kept 37 main runs queued on a 20-runner pool, and a v* tag's publish waited up to 21 min behind them.
   Guarded by `tests/superseded-runs.test.ts` and `tests/scale-budget.test.ts`.
