259. **An answer is never hidden** (`an-answer-is-never-hidden`). The answer to the developer's own question (Your
   questions) is shown where the question is, and one rule says when it is settled (`questionSettled`,
   `shared/your-questions.ts`): asking, or answered and not yet opened, waits for the developer; opened (`seen`, Done)
   or withdrawn is settled. The chat card shows the answer's first line under the question (`answerLine`, `momentView`)
   and a tap opens the whole answer in place and reads it (`TimelineCard` `expanded`/`after`: the answer sits under the
   tap target, so its links stay links); no Paseo plugin API scrolls a chat to a message (checked to 0.19.1). The new
   workspace view lists each unread answer in Needs you, last, with Home's answer look (`needsEntries` `answers`,
   `needLook`), the question and its first answer line; opening one reads it, and the rest of Your questions folds
   behind one "Your questions" row that opens the whole card in the reader, counted nowhere. 2026-12-05, the developer:
   "it's not clear where the answer is", and the new view had no Your questions at all. Guarded by
   `tests/question-answers.test.ts` and `tests/moment-cards.test.ts`.
