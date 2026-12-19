41. **One answer flow for every question** (`one-answer-flow-for-every-question`). A question is answered the same way
   wherever it is shown: the dialog, Needs you on Home and in the panel, the pill, desktop and phone all draw
   `QuestionBody` (`client/questions.tsx`), and what its one text field means comes from `answerDraft`
   (`shared/questions.ts`), never from the surface or its mode. The field appears only once its role is known: the
   developer's own answer (Something else, or a question with no options; Send sends it, no second click) or a note on
   the picked letter (Add note), each labelled so before anything is typed. Words with nothing picked are the
   developer's own answer, never a note Send can't send. The brief card's decisions follow the same shape. 2026-11-17:
   the panel showed an "Add a note (optional)" field before any pick, so writing your own answer took typing and then
   finding Something else, while the pill's popover hid the field until Something else. Guarded by
   `tests/own-answer.test.ts`. **A question reads the same wherever it is shown**: its note, links, PR line, task line
   and More context are one block, `QuestionContextBlock` (`client/question-context.tsx`), which `QuestionBody` draws
   and the chat's brief card draws under each decision that is a tracked question (`decisionQuestion`,
   `shared/brief.ts`), open and in a past card's read-only copy ("Show full question", "Hide original"). No surface
   draws a question's context its own way. 2026-11-27, the developer: "when the question pops up in the timeline, it
   doesn't show the links, in the sidebar it does, so it looks weird"; the timeline card drew only each question's
   text and options, so "(page below)" had no page below. Guarded by `tests/question-reads-the-same.test.ts`.
   **A disclosure reveals beside itself** (`a-disclosure-reveals-beside-itself`): a control that shows something shows
   it next to itself. On phones the brief card's source line (`SourceLine`) is the element right after the header row,
   never the footer, and since `a-source-line-says-something` it is always shown, with no ⓘ: only lines that say where
   to act remain, so hiding one would cost a tap for nothing (2026-11-28). Desktop keeps the footer, always shown. Details, Show more,
   Show full question, an option's chevron and Add note already open in place. 2026-11-27, the developer on a phone:
   tapping the ⓘ "does nothing": the line was the card's footer, off screen below a three-question card, and only the
   icon's tint changed. Guarded by `tests/disclosure-beside-itself.test.ts` (the real `BriefCard` under the native
   stand-in).
   **A source line says something** (`a-source-line-says-something`): a brief card has a source line only when it tells
   the developer what the card doesn't: where to act ("Answer it in Paseo's prompt just below.") or why Follow-up
   couldn't act ("No reviewers set for example/app; Add reviewers lets you pick."). A line that only names where the card
   came from ("Stated by the agent.", "From the failed turn.") is null (`pickBrief`), and without one there is no line on
   phones and no footer on desktop; a kept line shows on phones right after the header row, without a tap. Such lines saved by earlier versions read back as null (`sourceLineOf`). 2026-11-28,
   the developer on a phone, tapping the ⓘ: "The 'stated by the agent' info thing is useless lol, why is it needed".
   Guarded by `tests/source-line-says-something.test.ts` (every `pickBrief` branch, and the real `BriefCard`).
