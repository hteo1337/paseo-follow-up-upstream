353. **A filter hides nothing silently** (`filter-hides-nothing-silently`). Display's filters (Project, Host,
   Labels; `shared/filters.ts`) reach every count: Home's list and the sidebar view, the strip and badges, Follow-up's
   sidebar item badge, Catch up's count, deck and end, "Sign off & next" (Home, ⌘K, `/ok next`), Done while you were
   away, and `inbox_list`/`catch_up_deck`. Every Needs-you row Display shows is either kept or counted in
   `ArrangedHome.outsideFilter`, the "N need you elsewhere" on the filter line and the tools' `outsideFilter`; no
   filtered surface leads with a row the list hides (`filteredModel`). A peek (a tap on that count) shows everything
   on one screen and changes nothing saved: the badge and the phone keep the filters. 2026-12-06, the developer asked
   to hide everything outside the project being worked on; the filter already hid rows but Catch up and "& next" still
   dealt every project, and nothing said what waited outside. 2026-12-11, the developer: a "focus mode" that only means
   a project filter should just be a project filter; the filters keep their plain names everywhere. Guarded by
   `tests/display-filters.test.ts` and `INVARIANTS`.
