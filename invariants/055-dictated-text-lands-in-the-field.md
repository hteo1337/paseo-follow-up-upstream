55. **Dictated text lands in the field** (`dictated-text-lands-in-the-field`). A box's mic puts the
   transcript into the field's own words (`AnswerDraft.words`, invariant 53, on a question) at the caret, editable; it
   never sends. With Paseo's `usePaseoDictation` (and no paseo-dictation engine, which comes first: invariant 482)
   leaving the card mid-recording cancels it; with neither there is no mic, no key and no empty space, and an
   unavailable host says why in one line instead of doing nothing. 2026-11-18, Tom on 2.2.0: "add a microphone icon to the catch up mode to dictate my
   answer". Guarded by `tests/catch-up-dictation.test.ts`.
