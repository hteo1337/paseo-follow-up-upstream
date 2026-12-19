412. **A stats header spans its column's bar and number** (`a-stats-header-spans-its-cell`). The desktop PR stats
   table's header row and every person row take their column widths from one geometry, `statsColumns`
   (`shared/pr-stats-page.ts`): per stat column a lead, the bar, a gap and the number, the person column taking what's
   left. Each header's box is its cells' bar and number, and its label starts where the bar starts; no column is sized
   by flex. **A column reads as one** (`a-stats-column-reads-as-one`): the number starts right after its bar
   (left-aligned, `gap`), so the space between columns, the lead plus what the number leaves of its box, is always
   wider than the space inside one. 2026-12-15, the developer: "In this table, the division between the column is not
   clear"; right-aligned numbers ended a short lead before the next column's bar, so "2" sat closer to the next bar than
   to its own. A table too narrow for every column at its smallest is drawn as the phone's list, never overflowing.
   Guarded by `tests/pr-stats-header.test.ts` and the render check `statsHeaderAligned` in `scripts/screenshots.mjs`
   (`--only pr-stats-header`, and the `prs` flow's `prs-stats` shots): within 1 px at 1440, 1920 and 2560, and each
   number's glyphs nearer its own bar than the next.
