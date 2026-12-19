279. **One row per workspace** (`one-row-per-workspace`). Home, the sidebar view and phones list a workspace once,
   whatever groups its root agents' rows would fall into: `oneRowPerWorkspace` (`shared/home.ts`), the last step of
   `buildHome` before the sort, keeps the row in the first group of `SPEAKS` (Needs you, Sending, Working, Waiting, Later,
   Older, Quiet; in one group the workspace's own row, then its main agent's) and folds the rest into it, so Pinned
   (which lifts every pinned row from every group), each group, the badge, the strip and Needs you list and count it
   once. The one exception is another agent's own ask (invariant 250): Needs-you rows of different agents each stay,
   since folding one would hide an ask. A folded row's news rides on the row that stays only where that row can't say
   it: a Sending row becomes a quiet badge ("1 repair queued", "1 repair sent"); running agents are already its
   "· N running" (invariant 240). 2026-12-06, the developer's screenshot: a pinned workspace showed twice in the sidebar
   view's Pinned, its main agent's Sending row ("1 repair queued · sends when the main agent's …") beside its Needs-you
   row ("Question · … · 1 running"), because invariant 240's fold dropped only Working rows. Guarded by
   `tests/one-row-per-workspace.test.ts` (the screenshot's case, and every pair of groups two root agents can land in,
   through `arrangeHome`'s Pinned and counts).
