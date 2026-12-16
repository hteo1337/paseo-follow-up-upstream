893. **Nothing mounts twice for a layout guess, and content you can't see takes no click**
   (`content-you-cannot-see-takes-no-click`). The previous workspace view (`WorkspaceView`, `client/panel.tsx`) picks
   one, two or three columns from its width and places the cards from their heights (invariant 415). React Native Web
   reports both (onLayout) only after a paint, so the view used to draw one column first, then its columns: a new
   tree in which every card mounted again, and a click in between was lost. On the web both are now read before the
   first paint (`sizeNow` in layout effects: the view's width, each `Slot`'s height), so the first thing drawn is the
   columns, placed from real heights. Where a size can't be read before a paint, the guess is held instead of shown:
   the one-column tree (`held`: not on a phone, width 0) and `Columns` while it waits for heights are unseen and take
   no click (`pointerEvents="none"`). 2026-12-16: at 2560 the first click on a question's More context in Home's pane
   did nothing and the second opened it (1920 stays one column, so it was fine). Guarded by
   `tests/panel-held-until-measured.test.ts`.
