357. **Modules import each other without a cycle** (`no-import-cycles`). In `client/` and `shared/` no module reaches
   itself through value imports. A cycle makes evaluation order depend on which module loads first, so a value read
   at one module's top level can still be in its temporal dead zone when the other side loads first. Type-only
   imports are erased and don't count, and neither does a dynamic `import()`. When a lower module needs something
   from a hub, that piece moves into a module of its own that imports neither side; nothing re-exports it from the
   hub. 2026-12-10: main had five cycles, one of them 28 client modules around `client/home.tsx`, which other surfaces
   imported back for its reply box and permission block. The fix split out `client/agent-live.tsx`,
   `client/reply-box.tsx`, `client/display-split.tsx`, `client/display-store.ts` (the Display store, apart from its
   settings screen), `client/layout-notice.tsx`, `client/priority-line.tsx`, `client/note-link.tsx`,
   `client/card-link.tsx`, `client/spec-card-chip.tsx`, `client/before-after.tsx` and `shared/pr-tone.ts`, and moved
   `pendingAt` into `shared/task-due.ts`. The same day, in 2.8.0's sidebar rows, `client/sidebar-rows.tsx` read
   `PRS_NAME` from `client/prs-entry.tsx`, which reached back to it, and a test that loaded the pair the other way
   round threw "Cannot access 'PRS_NAME' before initialization". Guarded by `tests/import-cycles.test.ts`, which
   builds the static graph from the source imports and names each cycle with the modules tangled in it.
