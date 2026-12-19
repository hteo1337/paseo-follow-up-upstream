442. **A PR reads one state** (`a-pr-reads-one-state`). Whether a PR is open, merged or closed is `prState`
   (`shared/finished.ts`), on every host kind and every surface that decides finished or open: `finishedPr` and
   `settled`, the PR rows' status (`prPresentation`), the counts (`prTally`, the stack bar, the Done headline), the
   workspace view's Pull requests summary, the completion gate and its task, the workspace summary, `workspace_status`,
   `workstreams` and Summary. A complete read of the PR (GitHub's or GitLab's snapshot) always wins; without one (a host
   Follow-up can't read, such as Forgejo, or a read that never completed) the state the agent recorded with register_pr
   `state` (`recordedState`: OPEN, MERGED or CLOSED); else what a partial read saw. A PR settled on the agent's word alone
   (`recordedSettled`) has nothing to refresh and no deploy to check. The record is structured, never parsed from free
   text: a disposition says why, and "merged" or "closed" words in it were the only way to say it before `state`, so such
   a disposition is lifted into the record once where the state is parsed (`LEGACY_SETTLED`), and an explicit record
   wins. A live PR no read can see is open with its status unknown, never "all merged". Issue #771 (2026-12-14): a
   Forgejo PR with `snapshot: null` stayed open in the PR list, the counts and the sidebar summary after the agent
   recorded it merged. Guarded by `tests/unreadable-pr-settled.test.ts` and `tests/closed-prs-settled.test.ts`
   ([docs/rpcs-and-tools.md](docs/rpcs-and-tools.md#bounded-answers)).
