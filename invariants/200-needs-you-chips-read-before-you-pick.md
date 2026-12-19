200. **Needs-you chips: read before you pick** (`needs-you-chips-read-before-you-pick`). A Needs-you row answers its
   headline ask with one line of chips (`rowChips`, `shared/row-chips.ts`): a question's options, an action card's
   Done, Sign off, Open #N. A question row's line always ends with Read, whose width is reserved before any option's
   (`fitChips`), so it is never pushed off the line; it opens the question card itself (`QuestionBody`, the one every
   surface answers with, invariant 41), never a summary of it: in the row's peek on desktop Home (`PeekHost`, one host
   for agent turns and questions, `questionPeekId`; a question row peeks its question on rest or focus, Read pins it
   with peekStep's `pin`), and as a sheet on a phone and in the sidebar view (`lines={false}`: a row's own tap still
   opens the row). Nothing is hover-only: click, tap and keyboard focus reach the same card; one peek at a time; Esc
   closes and returns focus to the row. The card reads the list's copy of the question (`livePeekQuestion`): no read per
   row and none on open. A pick, Done or Sign off waits out a 6 s Undo window on the client and only then runs the
   card's own RPC (Undo, a reload or a closed tab sends nothing), and the clicked row holds its place
   (`keepInPlace`) reading "Sending … [Undo]", then "Sent"; that row's Undo is the only one on every surface (no toast
   over the list; Ctrl+Z still undoes). In the new workspace view (invariant 220) each index Needs-you question row
   carries the same line (`needChips`, on `needsEntries`' rows: no row or count of its own, invariant 224); its Read
   opens the row in the reader. A line draws no chip until it is measured. **A whole label is never capped**
   (`a-whole-label-is-never-capped`): a pick `fitChips` gives room for its whole label is `whole` and draws at its own
   width (no `maxWidth`), so the glyph estimate (0.64 em, which undercounts capitals and wide glyphs) never decides
   whether a short label clips; only a label the fit cuts is capped, and a 3-letter answer never is. 2026-12-07: the
   recommended "CSV" drew "A C…" on Home's row and in the panel with room to spare. 2026-12-02, the developer on the 11-29 chips: "you see a small
   snippet of text for the question and the answers ... For this to be usable it needs to actually give the full info
   to the user, a lot of the time we have large questions with lots of text." Guarded by `tests/needs-you-chips.test.ts`
   (rules, the fit at phone and sidebar widths, the pin, the phone's Undo, the index) and `tests/home-cost.test.ts`
   (Home with 20 rows: the chips and Read's open make 0 reads; the first frame draws main's texts).
