302. **A pointer ask is its question** (`a-pointer-ask-is-its-question`). A `needs_you` ask that only points at the
   workspace's open questions ("Waiting on your answer to Q30") is those questions: the worker records it as
   `questions: [...]` would (`pointedQuestions` in `shared/questions.ts`, run by `needsYouQuestions`), kind decision, so
   invariant 300's linked-brief rule shows the question once in the brief's place and time on Home, the sidebar, both
   Catch up decks, the workspace view and the chat card, counted once, and answering it settles the brief
   (`briefQuestionsEvent`). Only the one-line ask is read: a word beyond pointing ("Answer Q30, then merge #12") keeps
   the card as written, with the question its own item (two asks, two counts); links and context never count. An id
   that isn't open (answered, withdrawn, dismissed, never stored) is plain text and never folds. A pointer brief stored before this rule folds once on install (`POINTER_FOLD_MIGRATION`, `Inbox.foldPointers`,
   `foldPointerBrief`), in the inbox and the chat card. The tool text already
   said to use `questions`, and agents still wrote the pointer, so the fold is the server's. 2026-12-07, the developer:
   a review card titled "Waiting on your answer to Q30", with a PR's chips and Open PR, sat apart from Q30 ("why don't
   just bump the question?"). Guarded by `tests/needs-you-pointer.test.ts` and `INVARIANTS`.
