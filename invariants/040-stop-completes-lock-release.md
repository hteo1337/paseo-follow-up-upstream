40. **Stopping completes lock release before returning** (`stop-completes-lock-release`). The save deadline
   bounds work and persistence, never the ownership cleanup that follows them. `stopWorker` awaits lock release
   before its caller can exit. `Store.lock` releases its own token synchronously, without queuing filesystem work
   behind an expired save deadline, and leaves any replacement token alone. A failed release is warned after
   the attempt finishes, without rejecting shutdown.
   Guarded by `tests/worker-stop.test.ts` and `tests/worker-lock.test.ts`.
