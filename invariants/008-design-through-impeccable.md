8. **Design through `/impeccable`.** Every UI change goes through `/impeccable critique`, and you render every
   state yourself: desktop and 390×844, light and dark, no horizontal overflow. DESIGN.md and PRODUCT.md set the
   system and voice. User-facing copy calls the `about` feature "Summary". A 44px bar holds icons only: chips and counts go on
   their own wrapping line, so nothing pushes settings off-screen at 390pt. Never offer an action the server will
   refuse (an Add row at a cap): refuse up front with the reason, and never default to one: Dispatch's Workspace is
   the project folder for a project that isn't a Git repository and offers no worktree there (`takesWorktree`, the
   same preview an agent's dry run reads; `tests/dispatch-flow.test.ts`). Search never fuzzes numbers: ids match exactly
   or by prefix.
