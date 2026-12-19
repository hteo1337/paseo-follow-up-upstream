43. **A focused field and its Send stay in view** (`a-focused-field-and-its-send-stay-in-view`). On a phone, neither a
   bar docked under the content nor the keyboard covers what is being typed or the action that sends it. Every pane
   with a docked bar (Home's detail pane, the Overseer's pane, setup, Catch up's card) draws through `DockedPane`
   (`client/docked-pane.tsx`): while a field in the pane has focus or the keyboard is up, the dock drops its extras
   (Sign off, Sign off & next, Later; setup's Back and Continue; Catch up's whole move bar), the pane stops above a keyboard that overlays the
   page, and the focused field's primary form (the field with its Send, marked `PRIMARY_FORM`) scrolls into view,
   again whenever the keyboard or the dock changes size (`client/dock.ts`). Every answer form marks itself:
   `QuestionBody`'s field with its actions, the brief card's answer and note fields, Catch up's More context ask and note. No pane keeps its own typing or
   keyboard state for its dock. 2026-11-17: on Home on a phone, the question card's Send sat under the dock after
   Something else opened its field, because the dock hid its Sign off row only while its own reply box had focus.
   Guarded by `tests/dock-in-view.test.ts` and `scripts/screenshots.mjs --only dock-in-view` (390 wide, the keyboard
   down and up).
   **A dialog's actions stay in view** in a short window too: every dialog or sheet whose content ends in a row of
   actions draws through `DialogFrame` (`client/dialog-frame.tsx`). On desktop its body scrolls inside the height the
   window leaves (`dialogBodyMax`, `shared/dialog-fit.ts`: Paseo's desktop card, 85 % of the window less its overlay's
   padding, less its title bar and the measured footer) and the actions sit under it, outside the scroll, with a hairline
   above them while the body has more below; on a phone they end the sheet or dock through DockedPane
   (`pinOnPhone`). Dispatch, setup and release notes size their own frames to the window: the release notes' desktop
   dialog is its 720px reading column plus its inset, never past the window less 48px, and phones keep the host's
   full-width sheet (2026-11-30, the developer: "widen the release notes popup a bit, so these get in nice"; 2.6.0's
   screenshots read small at 600). 2026-11-29 (the kept-state
   critique): at 844×390, which a landscape phone reaches as the desktop tier, the PR sheet's "Open on GitHub" sat below
   the window's edge and scrolled with the body. Guarded by `tests/dialog-fit.test.ts` and `scripts/screenshots.mjs
   --only dialog-fit` (844×390 and 1280×600: each dialog's actions inside the window).
