489. **Rows never move under the pointer; an action fires only on the PR the developer saw**
   (`rows-never-move-under-the-pointer`). While the pointer is over the Pull requests page's list, a read never
   reorders, inserts or removes its rows: each keeps its section and place with its newest data (`steadySections`,
   `shared/steady-rows.ts`; `useSteadySections`, `client/steady-rows.ts`), and a quiet "N updates" pill, or the pointer
   leaving, draws the new order; the developer's own focus, search or repository applies at once. N counts the PRs
   whose place changed (added, dropped, another section, or moved among the rows both reads hold), never a row that
   only slid (`layoutChanges`), and every section count (the sections column, the count line) holds with the cards
   (`heldCounts`).
   Every row button (the primary, Retry, the ⋯ menu, the checkbox) runs through `ctx.guard`: a press on a row that took
   a new place or a new button within `MOVED_MS` (500 ms), or on another PR than the one under the pointer at
   pointerdown, does nothing and says "The list just changed under the pointer" (`movedRows`, `clickRefusal`); it covers
   touch and a pointer that arrives as the list changes. The pill and that hint sit raised in a tray docked under the
   list's scroll area (`SteadyFloat`), never over a row's content, the page title, the List/Stats tabs or the column
   heads, at any width. A merge the forge never confirmed reads "not confirmed" with
   Check (opens the PR), never "failed" with Retry, its line drawn whole and ending in "Check the PR before trying
   again" (`unconfirmedReason`), and a read showing the PR merged settles it; a Graphite merge
   waits 30 s (`GRAPHITE_TIMEOUT_MS`), not the status read's 8. 2026-12-15, the developer: right after the page
   loaded, the worker's cached list re-sorted when the fresh search landed and a Merge click merged the wrong PR, whose
   row then read "Merge failed: Graphite did not confirm the request". Guarded by `tests/steady-rows.test.ts`.
