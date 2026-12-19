445. **Opening the pane keeps the list as it was** (`opening-the-pane-keeps-the-list`). The Pull requests page holds
   which cards show all their rows (`shownAll`), not each card, because opening or closing a PR's pane draws the list
   again inside the split; a remounted pager opens on the open PR's page (`usePagedList`'s `follow` sets its first
   page). 2026-12-14: with All opened by Show all, opening a PR folded the card back to five rows and J stopped at the
   fold. Guarded by `tests/prs-pane-keeps-list.test.ts` and `scripts/screenshots.mjs --only prs-pane-list`.
