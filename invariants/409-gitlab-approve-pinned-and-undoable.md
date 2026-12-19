409. **Approve on GitLab is pinned to the head and can be taken back** (`gitlab-approve-pinned-and-undoable`). A
   GitLab merge request's Approve (the row, the pane, the batch bar, `A`, `pr_batch approve`) is `POST
   …/merge_requests/:iid/approve` with `sha` set to the head the developer saw (`glabApproveArgs`, `server/gitlab.ts`),
   so a push since is refused ("New commits on it since you looked, so nothing was approved. Look again first.",
   GitLab's 409), never an approval of code nobody saw. Its toast offers Undo for 8 s (invariant 372), which is
   `unapprove` (`POST …/unapprove`, a `pr_batch` action of its own, GitLab only), and both write through glab
   (invariant 336). Whether the developer may approve is GitLab's answer to the approve itself, never a rule of ours
   and never refused up front: the review's Approve is always sent, and a refusal shows GitLab's own words ("GitLab
   refused it: 401 Unauthorized"; after sent comments, as the warning). The approvals read's `user_can_approve` decides
   nothing: on 2026-12-11 a live gitlab.com project answered false for its author, then took the author's approval.
   Guarded by `tests/pr-review-gitlab.test.ts`, `tests/pr-undo.test.ts` and `tests/gitlab-writes.test.ts`.
