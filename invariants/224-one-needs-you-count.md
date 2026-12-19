224. **One Needs-you count** (`one-needs-you-count`). In the new view, every Needs-you number (the section header,
   open or folded, the header's "N need you", the overview's "N things need you") is `needsCount` of one list,
   `needsEntries` (`shared/view-r.ts`): one entry per index row, the tool asks as one row, then the asks and rows of
   the workspace's one Needs you block (`needsYouBlock`), so the count is the panel block's too. A task waits on you
   only while that list holds its ask (`taskWaitsOnYou`): the Tasks header and tile's "N waiting on you", a task row's
   warning and its reader's word read it, and the workspace's status reads the same rule (`waitsOnDeveloper`,
   `shared/questions.ts`: the covering question, else the card made from the task). A blocked task whose question is
   answered is the agent's turn ("Answered · waits on the agent") until the agent moves it; no new number. 2026-12-05,
   the header said "1 waiting on you" over an empty Needs you. An unread answer to the developer's own question (Your
   questions, `an-answer-is-never-hidden`) is one selector too (`unreadAnswers`, `shared/your-questions.ts`, unsettled
   by `questionSettled` and not asking): Home's and the sidebar's Answer row (`questionsByWorkspace`), the view's
   Needs-you answer entry (`needsEntries`, so every Needs-you count), its folded Your questions row and the Your
   questions card's count all read it, so the sidebar never says Answer while the view says nothing needs you; read,
   it leaves both. A folded Your questions row is no ask: the panel's Needs you stays empty with it. 2026-12-05, the
   sidebar said Answer over "Nothing needs you right now". Guarded by `tests/view-r.test.ts`.
