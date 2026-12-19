336. **GitLab writes go through glab** (`gitlab-writes-go-through-glab`). The developer's Merge, When ready, a stacked
   merge request's retarget, Add reviewers, Approve and its Undo (invariant 409) and a review's draft notes (invariant
   410) act on a GitLab MR through `glab api --method PUT …/merge` (Merge and When
   ready, pinned to the reviewed head with `sha`; never `glab mr merge`, whose `--auto-merge` merged at once on
   gitlab.com) and `glab mr update` with `--repo <project URL>` (and `glab api` to turn auto-merge off), argument arrays, in the reader's environment (no update check, `GITLAB_HOST` for a host with a port). They run only on a
   click or an agent's confirmed tool, like GitHub's (invariant 6). Every write goes through `Github`'s write funnel,
   which loads the GitLab module on demand (`gitlabWriter`), so nothing else imports it and GitHub's off state never
   gates a GitLab action. A GitLab MR ships the way GitHub mode does (`forgeMerges`): GitLab's own merge status decides
   readiness (`mergeBlockers`), Needs you offers Merge on an approved, mergeable MR, and every sentence names GitLab
   (`forgeName`). Under the host's RateLimit reserve an action's readiness reads reuse an MR read 30 s old or newer,
   leaving the reserve for the write (`gitlab-actions-spare-the-reserve`). Agents in a GitLab workspace are told mode `gitlab` (glab, never gh; `AgentMode`), `register_pr`
   takes the MR's URL, and `glab mr create`'s output is ownership evidence. What stays GitHub-only says "not on GitLab
   yet" where its control would be. Guarded by `tests/gitlab-writes.test.ts` ([docs/prs.md](docs/prs.md#acting-on-gitlab-merge-requests)).
