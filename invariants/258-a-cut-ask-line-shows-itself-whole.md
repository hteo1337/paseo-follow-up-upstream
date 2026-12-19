258. **A cut ask line shows itself whole** (`a-cut-ask-line-shows-itself-whole`, `chip-lines-read-as-one-block`). A
   Needs-you row's ask line ("Question · After you merge the green PRs #22 and #23, which…") and an option chip cut
   with "…" show their whole text on desktop web in one card (`useLineHover`, `client/line-hover.tsx`): after the
   peek's own intent (`peekStep`, 350 ms) at rest on the row or the chip, or keyboard focus on it, beside the row
   (`lineCardPlace`, `shared/line-hover.ts`: into the main area from the sidebar, to the left from a side panel at the
   window's edge, under or above it with no room beside, moved up to end inside the window), wrapped at 400 px and
   faded past its cap. Only when the text is actually cut (`isCut`); it stays while the pointer crosses onto it (its
   text selects) and leaves on mouse-out, Esc, a click elsewhere or a scroll that moves the row; one card at a time,
   and a chip's card wins over its row's. An option's card adds Recommended and its consequence under the label.
   A line card is drawn only where the row peeks nothing on hover of its own (Home's question card, invariant 200, or
   an agent's turn): the sidebar view, Home's selected row and the workspace view's index. An option's card shows on
   every desktop row, Home's included, and closes the row's peek as it opens (`usePeekClose`), since both sit beside the row.
   The card is plain DOM on `document.body` (`buildCard`): React Native Web has no non-modal portal, its Modal traps
   focus, and `position: fixed` in the sidebar is caught by Paseo's transformed container (offset and clipped). Phones change nothing (a tap opens the question); screen readers hear the whole line in the row's
   label and the card is hidden from them. A wrapped chip line's two lines sit `CHIP_ROW_GAP` apart
   (`shared/row-chips.ts`: 4 px, 6 on touch, half of before) on every surface, the chips and their horizontal gap
   unchanged, and toward the other line a chip's hit slop is half that gap, so targets never overlap. 2026-12-05, the
   developer: hovering a cut question in the sidebar's Needs you should show the whole question; the chip lines read
   as two blocks. Guarded by `tests/line-hover.test.ts`.
