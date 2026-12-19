206. **One question block** (`one-question-block`). A question looks and behaves the same in the chat and in the
   workspace view: the chat's card for one open question draws `QuestionBody` (`client/questions.tsx`), the component
   Needs you, Home's pane, the pill, the dialog, Catch up and phones draw, so they share one draft (invariant 205). The
   block is compact: options are letter badges (A-E also picks while focus is in the block), the note opens inside the
   picked option (one quiet line until it has words or the caret, so a pick adds no height) and Something else's answer
   inside its own card (one field, Add image an icon in it), the line about what the agent does shows only when it
   stopped, builds ahead or the question is big (`blockState`; the view's header already says stopped, so the view's
   block doesn't), the context has
   no task line (the task's row already says it waits on the question), a link the question's text names shows its
   title and isn't repeated below (`questionText`, `shared/questions.ts`), More context and ⋯ (Put in chat, Copy) are
   icons at the end of the Send row, and no hint line sits under the buttons: a disabled Send says why when hovered or
   pressed. A card with several decisions keeps the brief's own form. 2026-12-02, the developer: "the question block in
   the follow-up panel looks a bit different than the one on chat, I kinda prefer it in chat where it shows the option
   letter", "the whole 'Your answer' block can be part of the 'Something else' option section", "The 'More context'
   could be an icon button", "'Write your answer, then send it' - why is this written?", "The artifact link is also in
   the question and in the 'attachment'". Guarded by `tests/one-question-block.test.ts`, `INVARIANTS` and
   `scripts/screenshots.mjs --only question-block` (the side panel, the 1440 tab, the chat and a 390 phone, light and
   dark; logs each block's height and element counts as `qb-cost`).
