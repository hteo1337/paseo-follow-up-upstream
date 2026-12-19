176. **A row says it once** (`a-row-chip-says-what-the-word-does-not`, `the-line-wins-the-width`). A Home row's chips add
   facts its word doesn't say: the headline's kind (Permission, Question, Error, Paused) is the word and never a badge
   too, and `SAID_BY_WORD` (`wordSays`, `shared/home.ts`) drops what a word already covers ("Merge ready" on Merge, "No
   reviewers" on Add reviewers, "Approved" beside Merged or PR closed, which read as a contradiction). The desktop line
   starts at its own width (5.6 px a character, measured) up to `LINE_KEEPS` (`lineBasis`), never `flex: 1`'s zero basis, so in a narrow column the
   chip rail yields before the line is cut to a word; with room the line grows only to its own text (`lineWidth`) and the
   rail takes the rest, so no chip drops beside blank line. Invariant 34 still holds. The line's reserve leaves room for the rail's first, most telling
   chip (`railKeeps`, whole; `the-rail-keeps-its-first-chip`): the line keeps up to `LINE_KEEPS` first, then the first
   chip takes width from the line down to `LINE_FLOOR` (160 px, `lineFloor`; the ask is what people read, never a stub),
   and below that the first chip drops into "+N" too; chips past the first drop whole into "+N" (invariant 34), so a
   long line never cuts a failing check: a question row whose line is the whole question read "#142+1" with its "✗ 1"
   cut at 1280. Spare room goes to the line
   first (it grows a thousand times faster than the rail, up to `lineWidth`), so a line is never cut beside an empty rail: the rail's own basis is its first chip (`railKeeps`), never every
   chip side by side, since a chip that wraps out of a narrow rail would still hold its width (r6: "auto-send is off h…" beside
   80 px of blank). 2026-11-29 polish audit (P2-2): rows
   read "Permission · Acce… [Needs approval] [Merge ready]" and "Merged … [Approved]". Guarded by
   `tests/home-rows-say-once.test.ts` and `tests/row-chips.test.ts`.
