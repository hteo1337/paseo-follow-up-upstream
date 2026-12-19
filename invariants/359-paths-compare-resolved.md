359. **Paths compare resolved** (`paths-compare-resolved`). A path Follow-up compares with one Node or another process
   resolved (a script's `import.meta.url`, the agent hook's own directory, the temp dir, a settings file's target) is
   resolved on both sides, symlinks and all, so a symlinked Paseo home, data dir or checkout (macOS: `/var` is
   `/private/var`) names one place. A path that may not exist yet resolves its deepest existing folder
   (`realpathNearest`, `server/write-through.ts`). A script's entry check compares `realpathSync(process.argv[1])` with
   `fileURLToPath(import.meta.url)`, never the path as typed. 2026-12-09, an outside contributor on macOS: started
   through a symlinked home, the update watchdog saw itself as an import and never ran, and the worker's workspace text
   named the bridge unresolved while the hook's named it resolved, so every session start said it all again. Guarded by
   `tests/symlinked-paths.test.ts` (the watchdog run through a symlinked folder, a scan of every entry check).
