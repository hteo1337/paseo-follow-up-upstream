381. **Only the developer's PR is repaired** (`only-the-developers-pr-is-repaired`). Follow-up never sends repair work
   (review threads, conflicts, failed checks, restacks) for a PR someone else opened, and never tells an agent to push
   to its branch; it may still show the PR. Push rights are not ownership: a branch in the repository itself counts
   like a fork. One check decides it, `developersPr` in `shared/pr-ownership.ts` (`Snapshot.mine`: GitHub's
   `viewerDidAuthor`, GitLab's author against the signed-in user, read once an hour per host), and every "this PR needs
   work from our agent" decision goes through it: `repairable` (tasks and `taskGone`), `reviewAsks`, `needsRepair`, the
   Needs-you events in `server/inbox.ts` and the Overview's reason ("waiting for its author"). Unknown (a snapshot
   from before the field) reads as the developer's, as before; the next read says. 2026-12-10, a developer's report:
   their review on a teammate's same-repository PR was picked up, and the agent pushed to the teammate's branch.
   Guarded by `tests/pr-ownership.test.ts` and `INVARIANTS`.
