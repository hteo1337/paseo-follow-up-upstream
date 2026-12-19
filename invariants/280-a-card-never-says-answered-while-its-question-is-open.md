280. **A card never says answered while its question is open** (`a-card-never-says-answered-while-its-question-is-open`).
   A card, whatever its kind (question, Action, Review, decision), settles only three ways: the developer's Done (or a
   pick on the card); the card's Reply with words (`brief-action` `reply`, sent tied to the card as `briefReply`;
   it reads "You replied"); or the agent recording that the developer's chat message answered it (`record_answer` with
   the question's id, or id `"card"`, `Inbox.recordReply`). Nothing else: a chat message, even a bare option letter,
   leaves it open (`briefStep` `message`). Every card that asks and has no stored question shows a quiet Reply on every
   surface; a card about a stored question takes words as that question's answer, so the two never disagree. The chat,
   Home, the panel and the phone read cards through `shownBrief`, which shows a card stored as "You replied" open while
   a question it links is open; `shouldReopen` treats that as wrong (`brief-follows-questions` and the one-time repair
   `reopen-collapsed-briefs-2`). After free text leaves a card open, that turn's end check names it (`stillOpenLine`,
   from `hook-state/replied-<agent>.json`, `server/replied-open.ts`), and only then (about 18 tokens on such a turn
   end). Recording the developer's chat reply on its own card is the one thing an agent does to its own brief
   (invariant 4); Done and Read stay the developer's. The row goes with the card: a developer message keeps an open
   asking card's Needs-you row on Home, the side panel, the sidebar and the badge (`cardHoldsRow`, read by the
   reducer's rule #11; only run-state flags go), shown with its running mark while the agent works, until Done, the
   card's Reply or `record_answer` settles it. The Working count is separate. 2026-12-06: an agent's card pointed at an open question, the
   developer wrote the agent about something else, and the chat card collapsed to "Answered · You replied" while the
   question stayed open in Needs you; the developer saw the same on Action cards. Guarded by
   `tests/replied-keeps-question-open.test.ts`, `tests/brief.test.ts`, `tests/status-invariants.test.ts` and `INVARIANTS`.
