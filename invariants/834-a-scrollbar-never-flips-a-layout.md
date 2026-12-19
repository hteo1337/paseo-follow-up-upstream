834. **A scrollbar never flips a layout** (`a-scrollbar-never-flips-a-layout`). A layout that picks its shape by its
   own measured width (a card's image grid, pairs and tables; the reader's card-and-context row; the overview board's
   columns) can't make the scroll view around it flicker. Every vertical ScrollView in `client/` keeps its scrollbar's
   room (`STABLE_GUTTER`, `client/scroll-gutter.ts`; `./keyboard`'s ScrollView adds it itself), so the width inside
   never depends on whether the content overflows; and a width those layouts read goes through `useSteadyWidth`
   (`client/steady-width.ts` over `steadyWidth`, `shared/steady-width.ts`): a width that flips straight back (within
   `FLIP.ms`) to the one it just left, by no more than a scrollbar (`FLIP.px`), keeps the narrower one, which fits
   either way, so a scroll view Follow-up doesn't own can't loop it either. Any other change is taken as it comes.
   2026-12-15, a teammate's recording (2.8.1-beta.0, the new view): a card with 8 before/after screenshots switched its
   grid between 2 and 1 columns several times a second, untouched, with a scrollbar only in the 1-column frames;
   their scrollbars take space, the 2-up layout overflowed, the bar narrowed the card under stale cell widths, the
   narrower re-layout fit, the bar went and the card widened again. Guarded by `tests/scroll-gutter.test.ts` (the loop
   modelled frame by frame on the real card math: it flickers raw and settles with either guard; every vertical
   ScrollView carries the gutter) and `scripts/screenshots.mjs --only cards --shot card-scrollbar`.
