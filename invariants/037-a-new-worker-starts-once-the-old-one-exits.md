37. **A new worker starts once the old one exits** (`a-new-worker-starts-once-the-old-one-exits`). A worker that
   starts while the previous one is still shutting down waits for it and starts the moment it exits; a transient
   start-up failure never becomes a permanent load error. `Store.lock` (`server/store.ts`) waits while
   `worker.lock`'s owner is a live worker (`workerOwner`: a running pid whose command line, from /proc or on macOS `ps` (`psFacts`), is Paseo's plugin process
   and that started no later than the lock was written, so a pid reused by anything, another plugin's worker
   included, is stale): every second for the first minute, then every 30 s, with no cap, and `close()` ends the wait.
   Clearing a stale lock is claimed too (`worker.lock.recovery`, holding the clearer's pid); a claim whose holder
   isn't a live worker, or older than `RECOVERY_STALE_MS` (10 s), is removed, so a worker that died mid-clear can't
   block every later start. Every wait is reported. Meanwhile RPCs answer at once with "Waiting for the previous
   Follow-up worker to exit" (`follow.list` keeps the client's last list). Only a lock with no valid owner or
   unreadable state stays an error. The old side: a worker whose host IPC channel closes without a stop
   (`disconnect`) stops within its deadline, frees the lock and exits, even mid start-up (invariant 380). 2026-11-16: Paseo's self-update restarted its
   daemon worker, which exited at its own 10 s force-exit before stopping any plugin, and its tree kill missed them;
   the orphaned worker kept the lock, the new one threw "Another follow-up worker is running.", and Follow-up stayed
   down until a reload. Guarded by `tests/worker-lock.test.ts`.
