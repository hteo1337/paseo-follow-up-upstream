421. **A chevron opens its list** (`a-chevron-opens-its-list`). A control drawn with a chevron-down opens a list of its
   choices and says whether it is open (`aria-expanded` / `accessibilityState.expanded`); opening it picks nothing, a
   pick sets the value and closes the list, and Escape or a click outside closes it unchanged. The Pull requests page's
   repository filter and its Stats view's repository picker are one component, `RepoMenu` (`client/repo-menu.tsx`):
   All repositories first where there is one, then each repository, the current one checked. 2026-12-12, the
   developer: the filter's button "doesn't open the dropdown, but is a buggy mess"; it was a stepper drawn as a menu,
   each press moving to the next repository. Guarded by `tests/prs-filter-links.test.ts` (the real `RepoMenu`, and a
   scan of every client chevron-down control) and `scripts/screenshots.mjs --only prs-links`.
