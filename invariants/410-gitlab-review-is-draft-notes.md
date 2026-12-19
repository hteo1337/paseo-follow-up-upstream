410. **A GitLab review is draft notes, published once** (`gitlab-review-is-draft-notes`). Description comments on a
   GitLab merge request use the same store, box and `pr_review` as GitHub's (invariant 384). Submit creates one draft
   note per comment, in description order, with no position (GitLab has no thread on a quote), each note's text sent
   as a JSON body (`--input`) so glab never reads it as a placeholder or a file, then publishes them in one
   `draft_notes/bulk_publish` with the summary as `note` and the verdict as `reviewer_state` (`reviewed`,
   `requested_changes`), so GitLab sends one notification. On GitLab 19.7 and later it passes `ids` with only ours, so
   drafts the developer started on GitLab stay theirs; an older host publishes every draft, so the review box says so
   before Submit ("and N you started on GitLab", `startedOn`) and the plan names them. Approve publishes, then approves
   with `sha` (invariant 409); an approval refused after the comments went says so as a warning and keeps the comments
   sent, never re-sends them. A failure before the publish deletes the drafts it made and keeps everything local; a
   publish that may have landed reads the drafts back before deciding. The plan shows exactly the notes GitLab gets
   (`gitlabPlanBody`). The pane has no Conversation on GitLab yet: sent reviews are not read back there. Guarded by
   `tests/pr-review-gitlab.test.ts` (a fake glab).
