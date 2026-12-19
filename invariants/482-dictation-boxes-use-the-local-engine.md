482. **Dictation boxes use the local engine** (`dictation-boxes-use-the-local-engine`). Every box whose words reach an
   agent or a person (question answers and notes on every surface, the brief card's answer, note and reply, the reply
   box and the Assistant's box, Home's Ask, Dispatch and its note, More context, Catch up's note, PR review comments
   and thread replies, Report an issue, Compass's reading notes, a task's reason) has a mic when the paseo-dictation
   plugin is installed: `DictatedField`, `DictationField` or, in a composer row, `useComposerDictation`
   (`client/dictation.tsx`). It dictates through that plugin's engine over its unix socket
   (`<PASEO_HOME>/dictation/engine.sock`, its docs/socket.md), relayed by the worker (`server/dictation-engine.ts`), so
   there is one speech model in memory, never a second. The app records 16 kHz parts with that plugin's own recorder
   (`client/dictation-kit/`, copied unchanged, invariant 860), keeps each one in IndexedDB until the worker says the engine has it on disk, and never
   times out (`client/dictation-engine.ts`): a live bar under the box with the time and the words so far, × or Esc
   cancels, Done stops and puts the text in at the caret; slow reads "Still transcribing, your recording is saved"; a
   failure keeps the recording with Retry and Download (.wav). One recording at a time app-wide; leaving the box
   mid-recording stops it (keeps it), and text whose box is gone stays in the dictation plugin's Settings (a toast says
   so; `inserted` is sent only for text that reached a box). Plugin absent, not running or older than socket version 2,
   or no way to record (no web mic, and no phone-app recorder for plugins): no mic and no error (`follow.dictation-check`, the kit's ok / absent / unknown). Local only:
   no cloud speech, no network call with audio. A field's place in its parent goes on its column (`splitPlace`); a field
   that grows (`flex: 1`) is the part that gives up height, the bar never shrinks, so the bar can't spill over the next
   line and lose Done's taps (Report an issue on a phone). The field never goes below its own minHeight and its column
   never below the field plus the measured bar (`useColumnMin`, heights only), so a parent too short for both grows
   and scrolls instead of drawing the field under the bar (Report an issue's body is a `minHeight`, steady until then). A box's words always keep their room (`ask-keeps-room-for-its-words`): on a phone Home's ask sits beside five icon buttons, so it is the field alone until it's in use (focus anywhere in it, words, images or its recording), and then it takes the row with its mic and Add image (`SearchField` `onWide`); its bar is in the page's flow on a phone, pushing what's below down, and floats on an opaque card on a desktop. A box with a recording (live, transcribing, failed) is open wherever a quiet box collapses (`a-dictating-box-stays-open`: `DictationField` hands `field` its `open` flag and shows the mic then; a pick's quiet note keeps its height under the bar). A borderless field in a box of its own keeps the bar at its side padding, so the bar lines up with the words, never the box's rounded edge (`the-bar-lines-up-with-its-field`, `sideInset`; Dispatch's task). On a phone the mic puts the keyboard away when dictation starts (`dictating-puts-the-keyboard-away`, `keyboardAway`), keeping the caret, so the field and its bar have the room the keyboard took (Report an issue's sheet). 2026-12-15, the developer (Q281 = A, Q280: "Always local"): Follow-up's
   text boxes dictate through the dictation plugin's engine. Guarded by `tests/dictation-engine.test.ts` and
   `tests/dictation-boxes.test.ts`.
