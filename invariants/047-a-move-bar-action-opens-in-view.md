47. **A move-bar action opens in view** (`a-move-bar-action-opens-in-view`). Every action on Catch up's move bar opens
   its result where the eye already is, never appended below the card for the developer to scroll to. Where each one
   opens is one table, `MOVE_OPENS` (`shared/catch-up.ts`): More context and Later open as a sheet in the phone's dock,
   above the bar, and as a popover on their button on desktop (`MoveResult`, which takes focus, its first choice, and
   scrolls into view the least distance); Add a note focuses its field, which DockedPane or the browser brings into
   view; Open chat leaves for the chat; R focuses the card's row in the queue. With the keyboard up the sheet stays
   above it, so the ask box and its Ask buttons stay in view (invariant 43). Once a question card has an answer to
   send, Send to agent joins the bar too: the question's own Send (`onSendReady` on `QuestionBody`), never a second
   copy of the flow. 2026-11-17, Tom on 2.2.0-beta.3: "you press it and nothing happens, you need to realize you need to
   scroll down." Guarded by `tests/move-bar-in-view.test.ts`.
