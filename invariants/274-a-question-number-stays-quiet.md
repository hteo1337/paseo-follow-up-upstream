274. **A question's number stays quiet** (`a-question-number-stays-quiet`). A question's title is its heading; its
   number (Q12) is a reference. Every surface draws the title through `QuestionTitle` (`client/question-title.tsx`): the
   title in the surface's own style, then the number small, muted and regular in the same line box after a no-break
   space (it wraps with the title's last word, never alone), so a one-line row's
   clamp drops the number before any of the title and a screen reader hears the title, then the number
   (`questionSpoken`). Where a row has a meta line under the title (the narrow Needs you block) the number opens it
   instead; where a title bar takes only a string and cuts it to one line (the question sheet) the body opens with
   the whole title and its number. The workspace view's index rows carry the number as `Row.number`, and Activity timeline rows as `Activity.number`. Needs you items
   carry the plain title (`NeedItem.title`) and the number as `questionId`; the Questions list searches the number as
   its own shown field, so "Q12" still finds and highlights it. Text an agent reads (a More context ask, its
   instructions) keeps "Q12 · title" through `questionRefForAgent` (`shared/question-title.ts`), where the
   number is how it finds the question. 2026-12-05, the developer, about "Q232 · Make Needs you the one inbox for your
   other plugins?" in bold: the number is nice for reference but not the most important thing; about a dozen surfaces
   built the title as `${q.id} · ${q.title}`. Guarded by `tests/question-number-quiet.test.ts` (a scan of `client/` and
   `shared/` for that shape, the Needs you items, search, the rendered `QuestionTitle`) and the status invariant of the
   same id.
