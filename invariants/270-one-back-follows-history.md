270. **One Back follows history** (`one-back-follows-history`). The new view has one Back, plain "Back", that never
   names where it goes and goes one step back in the view's history, like any back button: a card opened from a
   question goes back to that question, then to the overview (the tab) or the index and Needs you (the side panel, a
   phone). Every press that opens a page (a row, a card link in a question, a tile, a chat card's tap) is a step
   (`navGo`); walking with ↑/↓ or j/k, the reader's Previous and Next, and the next ask after an answer add none, and
   opening the page already shown adds nothing. Esc and ← in the reader are the same Back (`navBack`). Only one Back
   is drawn at a time (`BackButton`): the narrow reader's bar, a tile list's bar, or the top of the tab's reader once
   there is somewhere to go back to; the old "Back to Q1" line and "Needs you N" bar are gone. 2026-12-05, the
   developer: one Back that follows history. Guarded by `tests/view-r-tab.test.ts` (the real view: history order, Esc,
   stepping, one Back on screen) and `INVARIANTS`.
