201. **A PR you can't merge never asks you** (`a-pr-you-cant-merge-never-asks-you`). Who merges a PR is one function,
   `whoMerges(pr)` (`shared/pr-workflow.ts`): `maintainers` when the developer's GitHub permission in its repository is
   below WRITE (`repository.viewerPermission`, read in the GraphQL query `Github.observe` already makes, no extra
   request; stored as `snapshot.maintainersMerge`), else `agent` (`agentMerges`, invariant 17), else `developer`. Only
   `developer` is asked to add reviewers or merge (`developerMerges`: Needs you, the inbox's reviewers flag, held
   merges, "No reviewers"); a maintainers' merge is quiet, so it flags nobody and still wakes "until this PR merges"
   snoozes and merge-triggered tasks. The PR row says "Waits on maintainers", the PR sheet says who it waits on instead of
   Merge, a merge plan refuses with the same line, and `pr_workflow` reports `canMerge` per repository. 2026-12-02, the
   developer: Needs you showed "#N is ready to merge" with a Merge button for PRs on a registry repository only its bot
   and maintainers can merge. Guarded by `tests/who-merges.test.ts`, `tests/pr-workflow.test.ts` and `INVARIANTS`
   ([docs/prs.md](docs/prs.md#who-merges)).
