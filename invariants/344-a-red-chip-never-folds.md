344. **A red chip never folds** (`a-red-chip-never-folds`). A desktop row's red chips (a danger badge such as
   Conflict or Budget reached, or a PR chip whose checks failed: `urgentChip`, `shared/home.ts`) never hide behind "+N".
   The rail holds their whole width (`railHolds`, the rail's min-width, beside "+N" when other chips fold), and the
   row's reserves leave it (`rowReserve` and `titleRoom` take `holds`), so the line gives up its text first, below
   `LINE_FLOOR` and down to nothing, before a red chip drops. Amber, green and grey chips still fold as invariant 34
   says. 2026-12-08 renders at 1440: a finished row whose line was "Rebasing acme/orchard#7311 onto main." drew its
   Conflict and its PR as "+2" while the line kept 33 characters: the rail's shrink factor took its share of every
   squeeze, so a chip that just fit dropped. The hold is the chip's drawn width (its label as drawn, "#142 +1"), and
   on the web it caps at the room the row leaves beside its title's floor, word, mark and "+N" (`holdsCss`): the time
   outranks a red chip, so a row too narrow for both still folds it (2026-12-09 rowchips at list 320: a fixed floor
   pushed a "+2" onto its time). On the web the rail folds by where its chips are now (`boxesWithin`, read at every
   refit): a chip's onLayout fires only on a size change, so a chip once out of a narrow rail kept its old x and stayed
   in "+N" beside free room. Guarded by `tests/red-chip-never-folds.test.ts` and `tests/row-chips.test.ts`.
