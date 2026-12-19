34. **Row chips never cover the time** (`row-chips-never-cover-the-time`). A desktop Home row's badges and PR chip
   sit in one rail (`ChipRail`, `client/home-list.tsx`) that yields before the time column moves: a chip that no longer
   fits wraps onto a second line the rail clips (so the last chip drops first) and is not drawn, and the rail says "+N"
   for it; a chip never truncates or shows as a sliver (`a-row-never-clips-a-chip`, `hiddenChips` over the chips'
   measured boxes; 2026-12-04: a lone "Conflict" read "C"). `railChips` (`shared/home.ts`) orders them red, amber, green, grey, so a failing check or a conflict
   outlasts "Approved"; the PR chip goes before a badge of its tone. A Needs-you row's word, the PR number and the time column never shrink, and the row's
   accessibility label names every chip, shown or not. Nothing runs onto the time (2026-12-04: "2 running", "+3" and
   "now" were drawn over each other at 1440), and each part of the line gives way in turn: the line first (shrink
   100000), down to `LINE_FLOOR` while the row has its `rowReserve` beside it (`lineFloorCss`, web) and below that to
   nothing; then the rail (10000), which keeps the "+N" count's width (`morePx`); the title never flex-shrinks, its
   max-width is the room the rest of the row leaves (`titleMaxCss`, 55 % cap, never under `TITLE_KEEPS`, 80 px); the
   running mark stays whole while the row has room (`markFloorCss`) and only in a list like 320 px gives way, down to
   its spinner ("· ◌"; the row's label still says "N running"). An update's Read pill sits in the same line, so the
   title's room (`titleRoom`) and the line's floor (`rowReserve`) both leave `READ_PX` for it (2026-12-06: a pinned
   update's Read was drawn over its "2m" at 1440). Floors are CSS min() values rather than shrink
   factors, since flexbox shares overflow by factor times width (any nonzero factor loses a pixel and an ellipsis)
   and factors summing below 1 absorb only that share of it.
   2026-11-16: in a 1024 px window the
   list is about 400 px and a row's chips were drawn over its age. Guarded by `tests/row-chips.test.ts`,
   `scripts/screenshots.mjs --only rowchips` (CDP box models at list widths 320, 360 and 400; writes
   `rowchips.json`) and `--only read-pill` (a pinned update's Read beside its time; writes `read-pill.json`).
