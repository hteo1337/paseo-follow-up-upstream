307. **A docked half scrolls on its own** (`a-docked-half-scrolls-on-its-own`). Every pane split into a scrolling
   part and a part docked under it (`DockedPane`: a card with its question docked below, Catch up's phone bar and its
   More context or Later sheet, Home's and the Overseer's dock, the side panel's, dialogs) bounds the dock to a share
   of the pane (`dockMaxHeight` in `client/dock.ts`: 60 %, 85 % while a field in the dock has focus) and scrolls the
   dock on its own when what it holds is taller, on the web and the native app. No dock caps its own height: a cap with
   no scroller cuts off what is past it. 2026-12-07, the developer on 2.7.0-beta.33 in the Paseo Android app: in Catch
   up a question's card link opened the card on top and the question docked under it, and a long question's options
   and Send ran past the screen with no way to scroll to them. `DockedPane` drew the dock as a plain View and
   `CardScreen` capped it at 420 px (360 on desktop). The workspace view's reader keeps its own rule (a sticky foot
   inside the reader's scroller, `footPin`), and Catch up on desktop has no dock. Guarded by
   `tests/dock-scrolls.test.ts` (the real `DockedPane` under the native stand-in: the last option and Send sit in the
   dock's own scroller, the dock's frame is capped at its share; no dock in `CardScreen` sets a `maxHeight`) and
   `scripts/screenshots.mjs --only split-scroll` (Catch up at 390×844 and 390×640, light and dark: the card link opens
   the split, and scrolling the question's half brings its last option and Send fully on screen).
