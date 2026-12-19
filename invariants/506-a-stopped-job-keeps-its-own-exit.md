506. **A stopped job keeps its own exit** (`a-stopped-job-keeps-its-own-exit`). A Wait job stopped by TERM, INT or
   HUP writes the exit its command returned, never the runner's interrupted `wait`. Under a time limit the runner waits
   on timeout(1) in the background; a stop interrupts that wait (128+n) and the trap forwards TERM, so the runner waits
   again until a wait ends with no trap during it (`job_trapped`, `server/wait-runner.sh`). Whether a job finished is
   never read from `kill -0`: dash reaps a finished child by itself at the next command boundary, so a job that exits
   right after the interruption is already gone while `wait` still returns the status dash kept. 2026-12-15 (CI, a
   docs-only PR): SIGINT to the launcher, receipt 130 instead of 143 after 102 ms, about 1 run in 150 under load.
   Guarded by `tests/wait-jobs.test.ts` (a preload holds the runner's forwarding `kill()` until the job has exited, so
   it is always reaped first).
