498. **A test run leaves the tree clean** (`a-test-run-leaves-the-tree-clean`). Tests write only under temp dirs
   (`tempDir`, or `fileTempDir` for a whole file's sync fixtures, `tests/support/store-temp-dir.ts`), never the
   checkout. A class that saves files refuses a data dir that isn't absolute where it is made (`PrInbox`: "" joins to
   the working directory), and CI fails when `npm run verify` and `test:install` leave anything changed or untracked
   (`git status --porcelain`; ignored outputs don't count). 2026-12-15: seven test files built `PrInbox` with
   `dir: ""`, every local run rewrote a tracked `pr-inbox-cache.json` at the repository root, and it was committed by
   accident twice; the file is no longer tracked and deliberately not ignored, so a new leak fails the check. Guarded by
   `tests/pr-inbox-dir.test.ts` and CI's "Tests leave the working tree clean" step.
