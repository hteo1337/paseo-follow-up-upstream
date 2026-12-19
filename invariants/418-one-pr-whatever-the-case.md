418. **One PR whatever the case** (`one-pr-whatever-the-case`). Owner and repo names are case-insensitive on GitHub and
   GitLab, so `Example/App#14` and `example/app#14` are one PR, and a workspace never tracks it twice. Keys keep the case
   they were first written in; every check that asks "is this PR already here" compares them with `samePrKey` or finds
   the PR with `findPr` (`shared/forge.ts`): discovery's add check (this workspace, its exclusions, other workspaces),
   the history candidates' count, and `register_pr` (`server/register-pr.ts`), which updates the PR it finds under the
   key it has and finds the parent the same way. Everything that walks a stack compares repositories with `sameRepo`
   (`downstack`, `downstackScan`, `stackRoot`, `inferBaseChains`, the Graphite read's match), so a child registered as
   `Example/App#14` on `example/app#13` merges as one stack. A submission receipt keeps the case of the link the tool printed,
   never the project's lower-cased name Paseo reports (GitLab keys stay lower case, as `register_pr` writes them). A
   PR saved twice before this rule is folded into one on the next discovery (`foldCaseCopies`): the registered copy
   stays, and parents, tasks and queued repairs that named the other copy name it; with no copies it only reads
   (invariant 2's `a-mutation-copies-only-what-it-changes`). Issue #732: a PR an agent created and then registered
   showed twice, once from the receipt (lower case) and once from `register_pr` (the repo's real case). Guarded by
   `tests/pr-key-case.test.ts` and `tests/pr-workflow.test.ts`.
