415. **Cards stay in their column** (`cards-stay-in-their-column`). In the wide workspace view (two or three columns) a
   card keeps the column it was placed in for as long as the view stays in its tier: a height change (a section folded,
   a question answered, a list that grew) never moves a card. Only a card added is placed, in the shorter column it may
   use, counting every card already there; a card removed moves nothing; a tier change places everything again.
   `placeCards` (`shared/workspace-layout.ts`) keeps every card of `previous` that may still use its column, and
   `Columns` (`client/panel.tsx`) keeps the placement per workspace and tier (`KEPT_PLACEMENT`), so a remount (switching
   rows on Home, reopening the tab) shows it as it was. The first frame waits until every card is measured or kept
   (`placementReady`, at most `FIRST_PAINT_WAIT_MS`), never a placement by order that jumps once heights arrive. Needs
   you and the agent card both live in the left column (Needs you on top), so nothing swaps when something starts or
   stops waiting. 2026-12-11 (#728, since 2.6.0): folding Pull requests moved Activity and the agents' cards to other
   columns, the shortest-column rule re-ran on every height change behind a 32 px hysteresis. Guarded by
   `tests/cards-stay.test.ts` and `tests/workspace-view.test.ts`.
