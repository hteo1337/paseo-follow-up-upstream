272. **What you reach for first** (`what-you-reach-for-first`). The new view's index has one order on every surface (the
   tab, Home's pane, the side panel, a phone): the Overview pinned on top (2026-12-08: it is obvious you are on it),
   Needs you right under it, Resources, Cards, then the machinery
   (Agents, Pull requests, Tasks) last, which starts folded with its header's count and most urgent state
   (`INDEX_ORDER`, `MACHINERY`, `startsOpen`, `shared/view-r.ts`). The side panel's dock reads in the same order, one
   row, Resources left to the board's strip (`dockTiles`, invariant 651). No section is sortable and no surface has
   its own order: one good default. 2026-12-05, the developer, on the side panel and the tab: "Needs you on top, then
   key resources (specs etc.), then cards, then Agents, PRs, Tasks". Guarded by `tests/view-r.test.ts`,
   `tests/view-r-panel.test.ts` and `INVARIANTS`.
