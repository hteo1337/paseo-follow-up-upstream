138. **Answering is optimistic** (`answering-is-optimistic`). The moment the developer answers a question (Send, Done,
   a lettered tap, Copy, Put in chat, a chat card's pick or Send answers, a waiting answer's Send), it reads as answered
   on every surface at once: it leaves Needs you, every count drops (Home, the panel, the pill and header dot, the
   sidebar), the chat card resolves and Catch up moves on, with no spinner on a card. One rule does it: the answer
   goes in flight in `client/pending-answers.ts` before the RPC, and every surface reads its workspaces through one
   overlay, `withPendingAnswers` (`shared/optimistic-answers.ts`), applied by the shared live store and `useWorkspace`,
   which draws the answer exactly as the worker records it (`developerAnswer`'s delivery states: sending, copied,
   in-chat), so nothing moves when the server's copy lands; an inbox row whose brief asked only answered questions
   resolves the same way (`withSettledBrief`, read inside the inbox store's one view via `settleWith`), and a brief-only
   chat answer holds its row (`holdAnswered`). A sent answer also drops its agent's flag, as the delivered message does
   on the worker (rule #11, the developer's message clears it), so the pill and the sidebar badge go with the card;
   Copy and Put in chat keep it (nothing sent yet). The panel's Activity draws its own overlaid copy while an
   answer is in flight, not the worker's page. A reply
   confirms the entry, kept overlaid until the client's copy shows it; the server's copy settles it (recorded, or
   answered or withdrawn elsewhere: no error, the card shows the recorded answer). A failure (an RPC error, offline, a
   timeout) drops the overlay: the question is back where it was with the pick, words, note and images, "Not sent ·
   <reason>" with Retry on the card, and the toast says it with Retry (in flight again) and Open, unless that card is on screen
   already saying it (`shownBy`: no toast covering the card that has its own Retry). A reload mid-send
   keeps the answer in flight for `RELOAD_GRACE_MS`, then brings it back as not sent unless the server's copy has it.
   The delay was never the worker: `follow.answer-question` records and replies without waiting on delivery
   (invariant 36); the card waited for the reply and then a `follow.get` refetch, two relay round trips. 2026-11-27, the
   developer on a phone: "When answering a question, it sometimes takes a couple of moments for it to register it
   seems, I want the ux to be instant and optimistic, if the send fails handle it well." Guarded by
   `tests/optimistic-answers.test.ts` (the overlay against the server's own `developerAnswer` on every count, the live
   store, the real `QuestionBody` hidden in flight and restored on failure) and `tests/quick-actions.test.ts`.
