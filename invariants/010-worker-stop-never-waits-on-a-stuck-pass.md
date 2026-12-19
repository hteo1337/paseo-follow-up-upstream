10. **Stopping never waits on stuck work** (`worker-stop-never-waits-on-a-stuck-pass`): stop finishes within one
   deadline, and work that ends inside it is kept. The worker's stop clears its timers, so a wait with no bound on work
   stuck on the daemon, Paseo or a CLI that never answers leaves stop pending for good (a reload waits on the old
   worker). `stopWorker` (`server/teardown.ts`) gives the whole stop one deadline (`STOP_WAIT_MS`, from when stop
   starts) and every wait what is left of it: start-up, hooks, `PrActions.close`, `closeConnections`, `Engine.stop` and
   the store's queue; bounds per wait added up to about 45 s. `Store.close` refuses new mutations at once, commits one
   already accepted if it finishes inside the deadline, and drops (with the "stopping" error, writing nothing) one that
   finishes after it. `STOP_WAIT_MS` (1.5 s) fits inside Paseo's own stop window: a plugin still running 2 s after
   `shutdown` gets SIGTERM. Guarded by `tests/worker-stop.test.ts`.
