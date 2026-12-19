275. **A row's title line is the row's** (`a-row-s-title-line-is-the-row-s`). On every row that opens when pressed and
   carries a line of answer chips (Home's rows in every layout, the new view's index question rows on desktop and phone),
   a press on the row's title line opens the row; answering takes a press on a chip. A chip's target never reaches up
   into the row's text (its slop is downward only, `CHIP_SLOP_DOWN`), so the drawn edge is the target's top edge.
   `ChipLine` (`client/row-chips.tsx`) takes `above`, the height of the row's content over the line at its shortest, and
   sets its gap with `chipLineTop` (`shared/row-chips.ts`): a single chip line's top edge also sits `CHIP_CENTRE_MARGIN`
   below the row's centre, so a press in the middle of such a row opens it. A line wrapped onto two adds no room, so on a
   wrapped row a centre press can land on the first chip line; its title line still opens it. A row with more text above
   keeps its own gap. On a phone a chip's target reaches `TOUCH_TARGET` (44 px: 32 px pill plus 12 down; toward a
   wrapped line's other line only half `CHIP_ROW_GAP`, so targets never overlap), and a phone row keeps that much
   padding under its chips. 2026-12-05: a click in the middle of a new-view index question row answered Q1 through its
   "B" chip: under a one-line title the chip line's target (pill plus 4 px of slop up) reached the row's centre (18 px
   title and a 5 px gap over a 22 px chip; 20 and 8 over 32 on a phone; 16 and 4 over 24 on Home's wide row).
   2026-12-06: clearing the centre for a wrapped line too left a ~50 px empty band under Home's title; the title line is
   what is kept. Guarded by `tests/row-middle.test.ts` and `INVARIANTS`.
