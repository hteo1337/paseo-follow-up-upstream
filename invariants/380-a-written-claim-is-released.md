380. **A written claim is released** (`a-written-claim-is-released`). Every way the worker exits gives back a
   `worker.lock` claim it wrote, whenever in start-up the exit comes. The store owns the release (`Store.releaseLock`,
   `server/store.ts`), known from before the claim is written, and the worker's stop asks the store for it, never for
   a release start-up was handed back (that one doesn't exist yet in the window between the claim reaching disk and
   `lock()` returning). A claim that lands after `close()` began is removed at once and `lock()` refuses. Invariant 40
   still holds: the release is synchronous and only removes this store's own token. 2026-12-09, CI: the orphaned
   worker's host went away right after its claim was written; `stop()` captured the still-null release, so the worker
   exited 1.25 s later holding the lock (about 1 run in 15 under load). Guarded by `tests/worker-lock.test.ts`
   (`SLOW_LOCK_RETURN_MS` holds the window open, so it fails every time without the rule).
