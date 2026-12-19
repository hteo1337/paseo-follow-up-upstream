887. **A live bar stays above the dock** (`a-live-bar-stays-above-the-dock`). A dictation bar scrolls itself into its
   scroll view whenever it appears or grows (`revealBar`, `client/dock.ts`): the least distance that shows it all,
   16 px clear of the dock and header, never again for the same height or a smaller one, so a sheet's bottom dock
   never covers its Done, × or Retry. Revealing the focused field doesn't cover this, because on a phone the mic puts the
   keyboard away and nothing has focus while recording. 2026-12-16, the phone renders of the dictation boxes: in Report
   an issue the bar's Done row sat under the Start report dock until you scrolled the sheet. Guarded by
   `tests/dictation-boxes.test.ts` (a live bar scrolls itself into view when it appears or grows).
