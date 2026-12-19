85. **A new task is checked once** (`a-new-task-is-checked-once`). `update_obligation` without an id is the only place
   a duplicate task is checked: against the workspace's open tasks (p95 7, max 14 live), token Jaccard on the first 60
   characters of each title (`shared/task-dup.ts`, `newTaskCheck` in `server/obligations.ts`). The caller's own exact
   whole title (case and punctuation aside, never cut at 60; `createdBy`) updates that task; a title at 0.5 or more is refused with at most 3
   lines, each naming an open task by id, and nothing is added; `new: true` adds it anyway. A clean write adds no words.
   No scans, no pairwise passes, no model; renames keep the id and are never checked; Follow-up's own writes (no caller)
   aren't checked; `createdBy` stays on the server (dropped from the list payload). 2026-11-22 live audit: 3-4 true
   duplicate tasks and 66 tasks renamed in place. Guarded by `tests/dup-check.test.ts`.
