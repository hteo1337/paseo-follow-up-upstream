318. **A read-only item has one Read** (`a-read-only-item-has-one-read`). Anything that only needs acknowledging (an
   answer to the developer's own question, an agent's update: a finished turn, a merged or closed PR; a notice that
   only informs) has one dismiss, and its word is Read (`READ_WORD`, `shared/read.ts`; `moves.signOff` says the same)
   on every surface: Home's and the sidebar's row chip, the new view's index and reader, the Your questions card,
   Catch up (D), the pill, phones, and the agent tools (`read`, and `question_action` `read`, with `done` its old
   name). Never Done (that word tells an agent something: a task card's Done), Got it or OK. A click takes it off every
   list at once: an answer reads as read in the client's store before the request (`withPendingReads`,
   `client/home-view.ts`), an update is the inbox store's own patch, and a row's Read is never held for an Undo window;
   a refusal brings it back with a toast (`READ_FAILED`). 2026-12-08, the developer, on an answered question card that
   offered Done · Reply · Make a task: "also here it should show read and not done, and instantly disappear when
   clicked on". Guarded by `tests/read-acknowledges.test.ts`, `tests/native-render.test.ts` and
   `tests/needs-you-chips.test.ts`.
