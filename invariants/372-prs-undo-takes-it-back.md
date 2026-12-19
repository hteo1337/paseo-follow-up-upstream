372. **What the Pull requests page can take back, it offers to** (`prs-undo-takes-it-back`). After Auto-merge, Turn
   off auto-merge, Ready for review, Mark as draft, Add reviewers or Pick reviewers…, one toast for the whole batch
   offers Undo for `UNDO_MS` (8 s); Undo runs the inverse (`UNDO_OF`, `shared/pr-undo.ts`) through `follow.pr-batch`,
   so `pr_batch` takes every inverse with the same plan → confirm. Add reviewers' Undo is `remove_reviewers` with
   exactly the logins that PR was asked (the batch answers them), never anyone else's request or a review already
   given. Merge has no Undo, a merge is final, and neither has Approve on GitHub, which can't take an approval back; on GitLab
   Approve's Undo is `unapprove` (invariant 409). A batch's plan reads
   the page's own writes for `WRITE_KEEP_MS` (`afterWrite`), so a search that still reads the old state never refuses
   the Undo; the rows stay as read, so none jumps section under the developer. Guarded by `tests/pr-undo.test.ts`.
