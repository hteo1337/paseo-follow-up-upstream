351. **One atomic-write helper** (`one-atomic-write-helper`). Follow-up replaces its own files (plugin data dir) through
   `writeFileAtomic` in `server/atomic-write.ts`: a temp file beside the target with a unique name (pid, a counter and a
   random suffix), then a rename, and the temp file removed when either fails. A hand-rolled `<file>.<pid>.tmp` name
   is shared by every write in one process, so two concurrent writes rename the same temp file and all but one reject
   with ENOENT. User-owned config files keep going through `server/write-through.ts`. Scripts that run under plain Node before
   tsx exists (`scripts/build.mjs` and what it imports) use its sync twin, `writeFileAtomicSync` in
   `scripts/atomic-write.mjs`, with the same temp name; tests' bundles under node_modules/.cache use `writeFileAtomic`
   through `tests/support/node-bundle.ts` (`a-shared-file-is-written-whole`). Guarded by
   `tests/atomic-write.test.ts` (concurrent writes all land and the last lands whole, a failed write leaves no temp file, and
   a sweep that fails on any pid-only temp file name in the repo).
