419. **A stack lands on its base** (`a-stack-lands-on-its-base`). The default branch is one branch a stack may land on,
   not the only one. Merge accepts a bottom PR whose base is the default branch or a branch no open PR has as its head
   (a long-lived integration branch such as `dev`), from one rule, `landingBranch` (`shared/pr-actions.ts`), over the
   snapshot's `baseIsPr` (GitHub's full read: whether an open PR in the repository owns the base; absent while not
   known, which still asks for a refresh). Everything that moves a stack moves it to that branch: children are
   retargeted to it as their parents merge (`githubExecute`, and the "Retargeted … to" line), Graphite's merge gets it
   as the trunk, and the restack repair names it. Once parents have merged, the branch is the one the stack's bottom
   tracked PR landed on (`stackLanding` over `stackRoot`): a merged parent's branch outlives it and then belongs to no
   open PR, so a child left on it after a failed retarget asks for a refresh instead of merging into it, and a restack
   two merges up names the landing branch, never the intermediate branch a merged copy kept. A confirm covers the
   landing branch too (`stackIdentity`): every read it makes must agree, so the merge uses the branch readiness checked. A merged PR's branch is never a landing branch, tracked or not (invariant 1014). A base that is another PR's branch still
   refuses with "Refresh the stack's parent relationships". Issue #733: a PR into an integration branch, with the
   default branch elsewhere, was always refused, since the bottom PR had to target the default branch. Guarded by
   `tests/pr-workflow.test.ts` and `tests/github.test.ts`.
