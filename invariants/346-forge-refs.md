346. **A change reads with its forge's sigil** (`forge-refs`). Wherever a person reads a PR's reference (rows, chips,
   cards, the new view, the PR sheet, Merge buttons and toasts, notifications, Overseer and brief text, a task's line)
   it is built by shared/forge.ts: `refOf(repo, n)` / `prRef(key)` give `!49` for a GitLab merge request (on GitLab
   `#49` is an issue) and `#49` for a GitHub PR, `fullRefOf` the same with its repository (`group/app!49`). Keys keep
   `#` (`prKeyOf`). The short noun follows the same rule: `changeNoun(repos).short` is "MR" only when every change
   counted is on GitLab ("Merge 2 MRs", "0 of 2 MRs merged"), else "PR". A bare `!49` in text links a tracked GitLab
   MR and a bare `#49` a tracked GitHub PR (shared/links.ts). Agent-facing tool text may keep "PR" but carries the
   right reference. Guarded by `tests/forge.test.ts`'s sweep: no display string builds `#${…}` outside
   shared/forge.ts. The other direction too (`forge-refs-readers`): what reads a ref back out of text (a task row's
   key shortened, a one-repo workspace's refs, a trigger the title already names, the line beside a chip, a repair
   brief's PRs, a chip's link, the reviewers ask) reads through shared/forge.ts's `refsIn` / `leadingRef` /
   `hasRef` / `REF_SOURCE` / `dropRepoFromRefs`, so `!49` reads as `#49` does; a second sweep fails on a `#\d` or
   `${repo}#` parse outside forge.ts.
