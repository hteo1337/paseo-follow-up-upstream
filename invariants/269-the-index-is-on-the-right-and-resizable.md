269. **The index is on the right and resizable** (`the-index-is-on-the-right-and-resizable`). In the new view's wide
   layout (the tab, Home's pane) the index (Needs you, Agents, Pull requests, Spec and linked, Tasks, Cards) is the
   right side of a `ResizableSplit` (invariant 32) and the reader the main side, so the view never reads as Paseo's
   sidebar and then a second sidebar, Paseo's explorer open or not. The divider drags, ← → move it (Shift for big
   steps), Enter or a double-click resets, and it is a focusable separator. Its share is view state, per device
   (`INDEX_FRACTION_KEY` in the device document, `readIndexFraction`), never a host setting, inside `INDEX_SPLIT`'s
   bounds (default the old fixed column, 272/300/320 px by the view's width, `indexDefaultFraction`; never under 240 px; the reader keeps 420 px; at most half). 2026-12-05,
   the developer on the tab: "put the column on the right ... draggable". It costs no more than the fixed column: at
   rest the divider is the side pane's border with no grip, and the split's panes are the reader and the index
   themselves (`mainTestID`, `sideTestID`); 2026-12-05 tab 1440 open 199 texts · 255 views · 5 reads against
   207 · 263 · 5, a new question 92 · 119 against 96 · 123 (`tests/support/view-r-cost.ts`). Guarded by `tests/view-r-tab.test.ts`,
   `tests/side-panes.test.ts` and `INVARIANTS`.
