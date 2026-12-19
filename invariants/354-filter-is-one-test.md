354. **The filter test is one function** (`filter-is-one-test`). `filterKeeps(view, { project, labels, hostName })` is
   the only rule for what the filters keep. `arrangeHome`, the worker's `catch_up_deck`, `inbox_list` and the
   Assistant's digest read it, and a path that sends the developer a notification calls it with the row's workspace and
   the saved `home_view`, sending only on true: what pings is what the list keeps, with no notification setting to keep
   in sync. Guarded by `tests/display-filters.test.ts` and `INVARIANTS`.
