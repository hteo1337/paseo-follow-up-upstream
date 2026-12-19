283. **Every search forgives the keyboard layout** (`every-search-forgives-the-keyboard-layout`). Every human search box
   finds what was meant when the words were typed on the wrong keyboard layout, through one fallback
   (`withLayouts`, `filterWithLayouts` and `layoutHint` in `shared/layout-swap/`, vendored from paseo-plugin-kit, plain JS so the bridge inlines
   it): Home's search and the sidebar filter (`search`), Settings search and `find_action` (`searchSettings`), the
   panel's section search (`filterItems`, Activity's worker search included), Your questions' history
   (`searchQuestionHistory`) and the Linked sheet (`linkedFilter`). Home's rules everywhere: typed matches first and
   converted ones after (a section filter keeps its list's order), a match is never shown twice, and the quiet
   "Showing results for" line (`LayoutNotice`) shows only when a converted query finds more. On web every such box's
   `Field` takes `onLayoutQuery`, the physical keys rebuilt as US QWERTY (`client/layout-capture.ts`); elsewhere the
   Hebrew SI-1452 and Russian tables. No box copies the conversion or the merge. 2026-12-06, the developer: Settings
   search should work like the workspace filter, so גשט on a Hebrew layout searches as "day". Guarded by
   `tests/layout-everywhere.test.ts` (each box with a Hebrew and a Russian query, the order, the hint, and a scan that
   every search box's field takes the physical keys) and `tests/layout-search.test.ts`.
