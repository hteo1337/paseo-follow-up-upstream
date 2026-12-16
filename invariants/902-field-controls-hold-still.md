902. **A field's controls hold still when focus changes** (`field-controls-hold-still`). A press on a control inside a
   field (its mic, Add image) blurs the field at `pointerdown`, before the click lands at `pointerup`. So whatever focus
   shows or hides in a field keeps its room: `QueryField`'s shortcut chip (`client/home-chrome.tsx`) is unseen while
   the field is focused (opacity 0) but never removed, and the controls beside it never move mid-press. 2026-12-16: at
   a desktop width, clicking the Home ask's mic started nothing; the blur brought the chip back after the mic, which
   slid ~75 px left before the mouse came up, and the click landed on the row. Guarded by
   `tests/field-controls-hold-still.test.ts`.
