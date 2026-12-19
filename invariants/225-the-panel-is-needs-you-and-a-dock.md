225. **The panel is Needs you and a dock** (`the-panel-is-needs-you-and-a-dock`). In the new view on a narrow surface
   (the side panel, a phone), the header is two short lines: the title with ↻, Auto and ⋯ (no line holds a lone
   button), then the counts, whose status keeps every number ("3/20 merged") and puts what waits first. Then the dock:
   one compact row in the index's order (Cards, Agents, PRs, Tasks; `dockTiles`, `shared/view-r.ts`, invariant 272),
   each only when its section has something (no "Cards 0"; a section whose items are all settled keeps its button
   without a count), never a Resources tile (the board's strip has them, invariant 651). A tile never cuts its name,
   count or status: the statuses show only when the whole row holds every one (`dockOneLine`, measured words), else
   none is drawn and the tinted count and the tile's label carry it (round 5, 2026-12-09: the two rows of tall
   bordered boxes went). Guarded on the phone (360, 390, 412 px) and the side panel (1440 and wider) by
   `dock words cut` in the view-r-panel renders. Under them the goal on one line, then Needs you filling what is left:
   every entry that fits its height and "N more" (`fitCount`), so at rest the panel never scrolls. A tile opens its list
   in Needs you's place under the view's one plain Back (invariant 270); a stack row opens its PRs in place and an
   agent row has its own Open chat. Nothing needs you is never a blank box: one line, then what is moving in the Agents
   and Pull requests lists' own rows (`quietRows`: running agents, then PRs in checks or review, at most 5), else the
   last activity's age in one unit (`lastActivityWords`). The tab's index shows at most 5 rows a section (`capRows`:
   the 4 first and "Show all N", which opens the whole list in the reader; invariant 271). It costs less than the index it replaces
   (`tests/support/view-r-cost.ts`, 2026-12-05: side panel 440 open 58 texts · 86 views · 5 reads against 92 · 115 · 5;
   tab 207 · 263 · 5 against 219 · 272 · 5). 2026-12-04, the developer picked the dock on top (Q226). Guarded by
   `tests/view-r-panel.test.ts` and `tests/view-r.test.ts`.
