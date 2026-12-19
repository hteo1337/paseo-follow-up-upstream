392. **A brief row never spans turns** (`a-brief-row-never-spans-turns`). Once a later turn starts (any turn start,
   or the developer's message), the brief then stored is sealed and its chat row is never re-appended: `sealedStep`
   (`shared/brief.ts`) drops it from a step's appends and `BriefTimeline` (`server/brief-timeline.ts`) drops a held
   update for it (`Inbox.sealed`). The seal is an id the Inbox keeps per agent in memory, never a field on the brief,
   so the stored brief, what the card shows and every guard that compares them are unchanged, and sealing costs no
   store write or broadcast; after a worker restart the next turn start seals again. Paseo replaces a re-appended timeline id in place but keeps the row's first position, so a
   row re-written after the next turn started covered that turn; covered turns joined into one span, and every
   whole-turn page Paseo reads (its agent tab, `<AgentChat>`) widened to the whole history. 2026-12-10, a 0.20.3
   harness daemon: the chat's opening read (40 items, whole turns) returned 661 of 632 items' rows (248 KB) against
   45 without whole turns, every brief row from seq 0, so each chat Paseo opened for a tracked agent loaded its whole
   history. The card shows a sealed brief's later state from the live brief (`shownBrief`, "A card trusts the live
   brief, not its row", [needs-you](docs/needs-you.md)); a sealed card that never reached the chat stays out of it
   (Needs you still shows it). Guarded by `tests/brief-row-spans.test.ts` (the real Inbox and BriefTimeline through a
   model of Paseo's paging: superseded, answered on the card and error cards across later turns, and every
   `sealedStep` event after a turn start) and `tests/compaction-turn.test.ts` (a superseded card reads superseded from
   the live brief, with no second row).
