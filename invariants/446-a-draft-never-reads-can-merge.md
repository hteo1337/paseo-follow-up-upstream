446. **A draft never reads Can merge** (`a-draft-never-reads-can-merge`). A draft's merge glyph says Draft whatever
   GitHub's merge state is (it can be CLEAN or UNSTABLE for one), so neither its row nor its pane offers "Can merge"
   until it is marked ready; conflicts still say so. 2026-12-14: a draft's pane said Draft in its head and Can merge
   under it. Guarded by `tests/pr-draft-never-can-merge.test.ts`.
