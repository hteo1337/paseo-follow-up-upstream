425. **A fold hides more than it costs** (`a-fold-hides-more-than-it-costs`). A folded list (`PagedRows`,
   `client/paged-list.tsx`) folds only when it would hide more than `PAGE.slack` (2) rows (`foldHides`,
   `shared/paged.ts`); otherwise it shows every row and no "Show all N", since a press that reveals one or two rows
   costs as much as reading them. 2026-12-12, the live review: a Pull requests section read "Show all 7" under five
   rows. Guarded by `tests/prs-design.test.ts`.
