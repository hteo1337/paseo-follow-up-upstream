943. **A shared file is written whole** (`a-shared-file-is-written-whole`). A file another process may read while it is
   written is replaced by temp file + rename, never written in place: a reader sees the old file or the new one, never
   a truncated half. Test files run in parallel `node --test` processes, so client code bundled for Node goes through
   `tests/support/node-bundle.ts` (`importNodeBundle`): the React Native stub and the bundle under
   `node_modules/.cache/<tag>/` are named by a hash of their contents and land through `writeFileAtomic` (invariant
   351), so a process reads exactly the contents it asked for whatever the others write; keys nobody used for an hour
   are pruned. The files `tests/hermetic-env.mjs` builds while other test files may import them (`scripts/build.mjs`'s
   generated sources, the settings index, the list fingerprint, the invariants index) are written with
   `writeFileAtomicSync` (`scripts/atomic-write.mjs`). 2026-12-16 (#941's verify, CI only): one process truncated
   `follow-client-stores/stub.cjs` while another's esbuild read it, and three `a-change-sends-only-what-changed` tests
   threw "Cannot read properties of undefined (reading 'OS')"; the coordinator: "Fix the class, not just this helper".
   Guarded by `tests/shared-cache-writes.test.ts` (a stub another writer is half-way through is never bundled: in-place
   writes fail it with the CI error; one name with different stubs; pruning; and a sweep that fails on any in-place
   writer into `node_modules/.cache` or over those generated files).
