296. **A harness run leaves no process behind** (`a-harness-run-leaves-no-process-behind`,
   `a-test-run-never-outlives-its-launcher`). However a run ends, SIGKILL included (an agent's tool timeout,
   `timeout -k`, the OOM killer), nothing it started keeps running. A daemon group from `spawnTracked`
   (`scripts/harness.mjs`) is also listed with a small reaper shell in its own session that reads the group ids on a
   pipe from the script; the kernel closes the pipe however the script ends, and the reaper sends the groups still
   listed SIGTERM, then SIGKILL after 5 s. Under `npm test` and `tsx --test`, `tests/hermetic-env.mjs` watches the
   run's launchers (every ancestor below the session leader, matched by start time; Linux reads them from /proc, macOS
   from one `ps` call a second): once one is gone the runner stops through its own SIGTERM path and a test file exits. 2026-12-06 15:17Z: systemd-oomd killed all of Paseo at 28.7 GB
   with 360 node and 259 esbuild processes alive; a killed launcher had left test runners going through every
   remaining file and detached daemon groups running. Guarded by `tests/harness.test.ts` (SIGKILL) and
   `tests/test-run-ends.test.ts`.
