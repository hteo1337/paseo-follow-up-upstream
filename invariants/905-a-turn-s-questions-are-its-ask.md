905. **A turn's questions are its ask** (`a-turn-s-questions-are-its-ask`). A turn that ends without a `needs_you` call
   but asked questions (`ask_question`) that are still open at its end has them as its ask: the brief is the one
   `questions: [...]` would make (kind decision, one decision per question, named by the question, invariant 302's
   fold), so whatever the turn would otherwise get (the "No ask stated" fallback, a PR card) links them, and the chat,
   Home, the panel and Catch up draw the question block once, in the brief's place. Only this agent's questions asked
   since the turn started count (`turnQuestions`, `shared/questions.ts`; `turnQuestionsRecord`, `server/questions.ts`;
   read by `Inbox.sources` through the worker's `turnQuestions` brief host); an older open question keeps its own
   brief, and a turn that asked nothing keeps the honest fallback. A turn's sources end where it ended: the end time is
   taken before any read, so a next turn that starts and asks (or calls `needs_you`) while the brief is built stays
   that turn's. A workspace whose Needs you is hidden (archived, tracking off; `needsYouShown`, `shared/attention.ts`)
   lists nothing on purpose, so no Needs-you block invariant checks it. `ask_question`'s reply for a new question says how to
   point at it at the turn's end (`askedPointLine`, `shared/agent-text.mjs`), as the duplicate reply did. 2026-12-16,
   issue #849: an agent answered the turn-end check by asking Q1 and stopped without `needs_you`; the check doesn't
   nudge its own reply (invariant 247), so the turn fell back to "No ask stated" and the chat collapsed to "Finished ·
   Waiting on your answer to Q1" with no card. Guarded by `tests/turn-questions-brief.test.ts`, `INVARIANTS`
   (`a-turn-s-questions-are-its-ask`) and `scripts/shots/turn-questions.mjs`.
