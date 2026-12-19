251. **A done card is never answered** (`a-done-card-is-never-answered`). An agent's turn-end needs_you kind=done asked
   nothing, so nothing answers it: a developer message leaves the done brief as it was (`briefStep`, `shared/brief.ts`),
   and the chat draws an agent's unflagged done brief as the one muted "Nothing needed" line in every state (`quietDone`,
   checked before `BriefCardBody` turns a closed brief into a Past card), so a version stored before this fix never reads
   "You replied · Answered" either. 2026-12-04, the side-panel prototype's small workspace: the first turn's "Nothing
   needed" card turned into "You replied · Answered 12:25 PM" when the next task was sent. Guarded by
   `tests/done-brief.test.ts` and the status invariant of the same id.
