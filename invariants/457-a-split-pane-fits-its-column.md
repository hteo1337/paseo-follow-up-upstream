457. **A split pane fits its column** (`a-split-pane-fits-its-column`). Every column of Home's split (the list and the
   detail pane, which holds the Assistant or the selected item) draws inside itself at every width, the side panel's
   860 included, where the split is narrower than both minimums and `paneBounds` gives the pane about 230 px: nothing
   in a column reaches past its padding (a row's hover fill may bleed `ROW_BLEED`, 8 px), and nothing draws over a
   neighbour. The class is a control sized by its words in a column that can be narrower than them, so the fix is in
   the kit: every `Button` is at most its container's width and gives way in a tight row (`flexShrink`, its title
   ending in an ellipsis; `minHeight` keeps a column from squashing it; its icon never shrinks and its key hint gives
   way first, `KEY_HINT_SHRINK`), a `Card`'s title gives way to an ellipsis
   and a folding card's header controls wrap under it once it is down to `CARD_TITLE_MIN` (Activity's tabs and search),
   Catch up's hover-title wrapper passes the width on, and Home's title row shares the shortfall with New instead of
   drawing "Home" under it. 2026-12-14 (#778's
   renders): at 860 the Assistant pane's Catch up button ran to the window's edge and the list's "Home" sat under
   Dispatch. Guarded by `tests/split-pane-fits.test.ts` and `scripts/screenshots.mjs --only pane-width` (both columns
   at 860 and 1440, light and dark, the Assistant and a selected workspace; writes `pane-width.json`).
   **A button never cuts a word** (`a-button-never-cuts-a-word`): fitting must not read as half-words. A kit `Button`
   lays its forms out off screen and draws the largest whole one that fits the room its slot gets (`buttonFit`): its
   label with its key hint, its label, its `shortTitle` ("Catch up · 2"), then its icon alone, its name kept as its
   accessible label and, on web, its hover title. The slot keeps the whole form's width (`iconAlign` puts a smaller
   form at its end for a header's trailing control), so the choice never feeds back into the room. The ellipsis is
   left only for a button with no icon and no short label. A caption beside a title is drawn whole or not at all
   (`WholeOrNone`: Home's version gives way before Dispatch, never "v…"). 2026-12-14 (#783's first renders): at 860
   the overflow fix read "Disp…", "Ope…", "Home v…" and "Catch up on 2 that nee…". Guarded by
   `tests/button-never-cuts-a-word.test.ts` and the same scene, which also fails on a cut kit-button label or caption.
