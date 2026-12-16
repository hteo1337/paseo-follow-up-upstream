314. **Shared browser storage is written per entry** (`shared-browser-storage-is-written-per-entry`). Paseo evaluates
   each host's client bundle on its own, so with two hosts on one page every Follow-up module runs twice, each copy with
   its own memory, over one localStorage, sessionStorage and per-plugin device document. A module that keeps something
   there writes only the entries it changed (a key per entry: pending answers `follow-up:pending-answer:<workspace>/<question>`,
   answer drafts, reply drafts, applied sidebar requests `follow-up:sidebar-view-applied:<at>`; or one value per key), never its whole in-memory map to one fixed key, and never brings
   back an entry the storage no longer holds (the other copy settled it). The device document `follow-up-view` saves
   only the keys a write changed, on top of the latest saved document, and reloads and tries again when a save is
   refused (`documentSync`, `client/view-store.ts`). 2026-12-08 (the multi-host audit): both hosts' copies wrote their
   whole pending-answers map to `follow-up:pending-answers`, so answering on one host dropped the other host's answer in
   flight and a reload lost it; the view document was saved whole from each copy's own snapshot the same way. Guarded by
   `tests/shared-browser-storage.test.ts` (each module loaded twice against one storage, and a scan for `setItem` on a
   fixed key in `client/` and `shared/`).
