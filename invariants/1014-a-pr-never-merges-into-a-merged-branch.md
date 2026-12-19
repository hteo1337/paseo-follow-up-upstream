1014. **A PR never merges into a merged PR's branch** (`a-pr-never-merges-into-a-merged-branch`). A base that is a
   merged PR's branch is never a landing branch (invariant 419). One rule, `mergedBase` (`shared/pr-actions.ts`),
   decides it from what the reads already ask (`MERGED_BASE_FIELDS` inside `baseRef`): no open PR owns the base, and a
   merged PR had it as head while the branch's tip is still that PR's merged head; the default branch never counts,
   and a long-lived branch such as `dev` that merged through a PR once and moved on stays a landing branch. GitHub's
   full read writes it to the snapshot and the Pull requests page's read to the row as `baseMerged` (`{ number,
   into }`). Then `landingBranch` is null and `mergeBlockers` names it first, "Base #<n> merged: retarget to
   <into>" (`prs.baseMerged.blocker`, `baseMergedLine`), so the workspace merge, the page's merge (`inboxAct`), `pr_batch`
   merge and every agent merge path refuse with that reason, which says what to do since an agent has no button. The
   page says what happened, "Base #<n> merged" (`prs.baseMerged.status`, `baseMergedStatus`), on the row, the pane head,
   the merge fact and the stack rail's pill, never the button's words again (2026-12-17 review), and offers
   Retarget (`pr_batch` `retarget`, `gh pr edit --base <into>`) in place of Merge, with Undo (`unretarget`, back to the
   branch the worker's own write recorded; invariant 372). Status invariant `a-pr-never-merges-into-a-merged-branch`
   checks every open PR of the grid. 2026-12-17, the developer's own #916/#918: #918's base was #916's branch; #916
   merged, the branch stayed, and Merge merged #918 into it, so its code never reached main. Guarded by
   `tests/stale-base.test.ts` and `tests/status-invariants.test.ts`.
