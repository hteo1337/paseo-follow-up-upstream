855. **A cancelled check is never a failed one** (`a-cancelled-check-never-failed`). Every reader of a head's checks
   judges each check's newest run (invariant 497) by one rule, `checkVerdict` (`shared/latest-checks.ts`): the checks
   notice and `wait_for_checks` (`parsePr`), rows and chips, the Pull requests page's rows and facts, and GitLab's
   `checksOf`. CANCELLED or STALE (GitLab `canceled`) is never a failure. A cancel superseded by a newer run of that
   check, and a cancelled check that isn't required, say nothing. A required check whose newest run was cancelled, with
   nothing newer (a `timeout-minutes` limit or a hand-cancel), is its own final state (`Snapshot.cancelledChecks`):
   neither failed nor awaited. Rows say "Check cancelled", the chip "⊘ 1", merge lists "Cancelled required checks",
   Rerun failed checks reruns it (`rerunTarget`, `rerunFailed`, the page's row when its workspace's read names it), and
   `wait_for_checks` ends with "1 check cancelled on <head>: build" once nothing runs and the head has been quiet
   `WATCH_CANCELLED_SETTLE_MS` (3 min: a newer run lists its own jobs seconds after it cancels the older one). SKIPPED
   and NEUTRAL are reported, never failed. 2026-12-15: a PR opened with a label had its push run cancelled by the label
   run; before the newer run listed its jobs the notice said "3 checks failed" for three cancelled checks, and after it
   passed a cancelled push-only job would still have read as failed. Guarded by `tests/cancelled-checks.test.ts`
   ([docs/wait-for-checks.md](docs/wait-for-checks.md)).
