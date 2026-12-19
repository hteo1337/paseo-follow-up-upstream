271. **Only what isn't settled, by default** (`only-unsettled-by-default`). The new view's lists show what isn't
   settled, each with "Show all N" for the rest (`unsettledRows`, `showAllWords`): open PRs (a merged or closed PR or
   a stack of them is settled, `finishedPr`), open tasks (`finishedTask`), unsettled agents (a closed contributor or
   subagent, `finishedAgent`), relevant links (a linked item whose status ended, `finishedLink`); questions follow
   `questionSettled` (invariant 259: an unread answer is a row, the rest folds behind "Your questions"). Every count (the section headers, the side panel's tiles and their lists) is the
   unsettled one; `all` carries the total. The tab's index ends a section with "Show all N" when it caps or leaves a
   settled row out; a tile's list expands in place. Subagents: the inbox row's `subagents` counts unsettled
   descendants and `subagentsAll` every live one (`descendants`, `server/inbox.ts`); `follow.agent-tree` lists
   unsettled ones (and a closed parent above one) unless `all`. 2026-12-05, the developer: the tab read "Pull requests
   531" (every PR the workspace ever tracked) and "531 subagents"; live, that main agent had 555 live descendants, 528
   of them closed, because Paseo closes a finished subagent (idle unload) and never archives it, so the old count only
   grew. Guarded by `tests/view-r-tab.test.ts` and `INVARIANTS`.
