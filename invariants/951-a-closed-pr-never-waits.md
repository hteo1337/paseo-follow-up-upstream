951. **A closed PR never waits** (`a-closed-pr-never-waits`). Nothing waits on a PR closed without merging, and no
   surface reads one as open: a task with a merge or deploy trigger whose PR closed unmerged comes due at once as
   "#7 closed unmerged" (`taskSchedule`, `shared/task-trigger.ts`), never as a merge and never "After merge" for good,
   the same fact `taskDue` gives a task without a trigger (invariant 83); the Pull requests page's parsers give a closed
   PR or merge request no row (`parsePrNode`, `parseMrRow`), never an OPEN one. This extends invariant 63's
   `closed-prs-are-settled` to task waits and the page. 2026-11-29, the developer: "also closed PR should be marked as
   settled, it doesn't seem like that"; the 2026-12-16 audit found merge-triggered tasks still waiting on closed PRs.
   Guarded by `tests/closed-pr-every-surface.test.ts` (rows, Home, Needs you, repairs, task waits, check watches, counts,
   the Overview, the page), the status invariant `closed-prs-are-settled` and its fixture in
   `tests/status-invariants.test.ts`.
