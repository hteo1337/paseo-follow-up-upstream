158. **A source names its own repository and holder** (`a-source-names-its-own-repo-and-holder`). A source that names
   its repository (a GitHub issue or PR, any github.com link: `parseSource` sets `repo`) goes only to a project whose
   checkout's `origin` is that repository: the project's repository is Paseo's remote key, else the checkout's own
   `origin` (`gitProjectRepo`, `checkoutRepo` in `server/daemon.ts`, read once an hour per path), since Paseo keeps the
   key it derived when the project was added. With no such project `resolveWhere` asks ("No Paseo project has
   owner/name as its origin. Pick a project, or clone…"), so the plan carries a blocker and can't be confirmed as is;
   it never falls back to the last used or the only project. The developer's pick and the source's live workspace still
   come first. `existing` reads the same keys `follow_link_item` and tracked PRs use, for every source kind
   (`sourceHolder`, `shared/issue-workspace.ts`): the PR's tracking workspace, else whoever links the source's key (a
   Linear key, `owner/name#12`, a link's URL, keyed as `classifyLink` keys it) or tracks a PR on Dispatch's own
   `issue-12-…` branch in that repository. This narrows invariant 92's order and widens invariant 95's predicate to
   every linked key. `gitProjectRepo` is the one reader of a project's repository: Dispatch, the PR workflow's paths
   and repositories, and discovery's workspace repository (`workspaceRepos`) all go through it, and no other production
   module parses a remote key (`projectRepo` is private to `server/daemon.ts`). 2026-11-28, on
   2.6.0-beta.7: a dispatch dry run of a GitHub issue said "Guess: last used project" and picked an unrelated work
   repository, though a project's checkout had that repository as origin, and reported no `existing` for an issue a
   live workspace linked. Guarded by `tests/dispatch-core.test.ts`, `tests/dispatch-flow.test.ts` and
   `tests/taken-issues.test.ts`; the single reader by `tests/dispatch-flow.test.ts` ("only gitProjectRepo reads a project's
   repository").
