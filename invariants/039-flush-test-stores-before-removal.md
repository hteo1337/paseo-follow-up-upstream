39. **Flush test stores before removing their directory** (`flush-test-stores-before-removal`). Tests construct
   every queued writer through `tests/support/store-temp-dir.ts` (`testStore`, or `trackPersistence` for a direct
   writer) and use its `rm` for cleanup. Removal drains every instance, including reopened stores and stores in
   subdirectories, before touching the directory. A writer with `flush()` uses it; a write-through `mutate()`
   queue drains with a no-op mutation, which never saves another value. The guard follows inherited methods.
   A failed flush fails cleanup and leaves the directory intact.
   Shutdown tests may discard an intentionally stuck fake only when it can never perform filesystem writes.
   **A temp dir is removed after its writers** (`a-temp-dir-is-removed-after-its-writers`): every test makes its temp
   directory with `tempDir(t, prefix)` (removed after the test) or removes through the helper's `rm`/`rmSync`, never
   fs's own, store or no store. Removal drains the registered writers, then retries (`REMOVE_RETRIES`), so a write
   nobody registered (a fire-and-forget read, a child's last line) can't fail cleanup with ENOTEMPTY (2026-11:
   compass-suggestions on CI).
   Guarded by `tests/store-temp-dir.test.ts` and the held-fsync regression in `tests/pr-workflow.test.ts`.
