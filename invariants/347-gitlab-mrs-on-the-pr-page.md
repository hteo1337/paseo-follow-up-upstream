347. **GitLab merge requests are on the Pull requests page** (`gitlab-mrs-on-the-pr-page`). The page lists the GitLab
   merge requests the developer is on beside GitHub's PRs (`LISTED_FORGES`, `shared/pr-inbox.ts`): authored, asked to
   review, assigned, merged in the last day and the open ones they approved, from each GitLab host of a repository
   Follow-up follows, in a few `glab api` list reads a host (`listMine`, `mineQueries`, `server/gitlab.ts`), never one
   read per merge request. The reader loads on the first list, so a GitHub-only host never loads it (invariant 335); a
   host with GitLab and no GitHub sign-in still gets the page, titled "Merge requests" (`pageNoun`). What GitLab can't
   do here is absent, never broken (`FORGE_ACTIONS`, `forgeActs`): a GitLab row has Merge, Auto-merge and Add reviewers
   through glab (invariant 336), Approve with Undo (invariant 409), no Ready for review or Back to draft (a batch's
   refusal says "not on GitLab yet"), and its pane shows the description from the list read (no request), with the
   review box (invariant 410) and no Conversation or Files. GitLab's list says nothing of pipelines, required approvals, threads or line counts, so
   those slots are blank (`Glyph.unknown`), never a dash or "+0 −0", and nothing says them aloud. A host that fails keeps its last rows and says GitLab. Guarded by
   `tests/pr-inbox-gitlab.test.ts` (a fake glab).
