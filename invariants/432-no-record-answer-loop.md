432. **No record_answer loop** (`no-record-answer-loop`). A turn-end check names the card the developer wrote to
   (`card`, invariant 280) only while that card can take `record_answer` "card", by one rule, `cardHoldsRow`
   (`shared/brief.ts`): the developer's message notes `card` only for a card that asks (`Inbox.turnStarted`, so never
   the fallback "It didn't say what it needs from you", invariant 21, a done card, a failed or paused turn's or a
   permission's), `Inbox.recordReply` takes exactly those, and the turn end drops `card` when the live card no longer
   asks (`stillOpenAfterReply`'s `cardAsks`) or the turn called `needs_you`, which replaced it (`turnEndDecision`, both
   the Stop hook and the turn-end event; stored question ids stay named). So a check never asks for a call that is
   refused, and a check turn never leaves a fallback card that restarts it. 2026-12-13 (an outside report): after a
   turn that stated nothing, each developer message noted `card`; the agent's needs_you done raced the turn end, which
   still said "Your card is still open", `record_answer` refused ("no open card"), and the check's own turn left a new
   fallback card, round after round. Guarded by `tests/no-record-answer-loop.test.ts` and `tests/brief.test.ts`.
