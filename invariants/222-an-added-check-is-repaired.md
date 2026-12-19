222. **An added check is repaired** (`an-added-check-is-repaired`). A failing optional check is no repair until the
   developer adds it: Add to repairs beside it in the PR reader (`AddToRepairs`, `client/pr-sheet.tsx`), or an
   agent's `add_repair`, sets `follow.control` `repairCheck`, kept on the PR (`repairChecks`). While it fails it joins
   that PR's checks repair (`tasksFor`, `server/tasks.ts`); a required check is refused (it is repaired already), and
   so is one not failing now. The click's own write re-derives the queued message (`Engine.settleTasks`), so it never waits
   for a tick the governor holds. Without an added check the repair's title and fingerprint are what they always were.
   Guarded by `tests/view-r.test.ts`.
