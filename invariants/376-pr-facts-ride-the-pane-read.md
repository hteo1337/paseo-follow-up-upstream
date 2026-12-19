376. **The pane's facts ride reads Follow-up already makes** (`pr-facts-ride-the-pane-read`). The Pull requests pane's
   facts column (Status, Checks, Reviewers, Linked, Assignees, Labels) costs no new request: assignees, the issues the
   PR closes (`closingIssuesReferences`) and up to 100 checks on its head (`CHECKS_PAGE`) ride the pane's one
   `detailQuery` (1 point measured before and after, 2026-12-09); a read holding a running check is read again after
   `OPEN_MS`, a settled one when the PR moves. Linked (`prIssueLinks`, `shared/linked.ts`) adds the branch's Linear keys
   (less those the owning workspace excluded) and its linked issues from linked.json, never a Linear read; a key nobody linked opens at the
   Linear address another item gives, else shows as plain words. A merge request shows what GitLab's list gives
   (assignees) and the branch's issue; its View all opens the pipelines. Checks' View all lists every check in place
   from that read (failed first, `checksInOrder`, a page at a time, the rest a link), else opens the forge's Checks tab (`checksUrl`). Reviewers has Add
   on the developer's own open, ready PR (`canAddReviewers`: the `ReviewerPicker` in place, `pr_batch` add_reviewers
   with `reviewers`, whose plan asks the picked beside those already asked and refuses only a pick of nobody new; the
   write asks only those with no open request, `alreadyAsked`, so Undo takes back this click's requests, never older) and
   Refresh (the page's fresh read, `pr_inbox` `fresh`). Description has Edit on the developer's own open PR
   (`editLink`: the PR on GitHub, `/edit` on GitLab). On a narrow pane or a phone the column folds into Checks ·
   Reviewers · Linked · Assignees lines (`foldedFacts`), each opening its block in place; Pick reviewers… opens Reviewers.
   `pr_detail` returns assignees, linked and checks (`factsForAgent`). Guarded by `tests/pr-facts.test.ts` and
   `scripts/screenshots.mjs --only prs-facts`.
