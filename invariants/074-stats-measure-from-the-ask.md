74. **PR statistics measure from the ask** (`stats-measure-from-the-ask`). Every review clock (time to first review,
   waiting now, review turnaround, time to merge) starts at the PR's ask (`k`: its first review request, counted
   from ready when made on a draft, else ready itself), never at its creation, so drafts and "opened early, asked
   later" never count as waiting. A stacked PR (based on another PR's head; stack-aware is the default) starts no
   earlier than its parent's first response, or its parent's merge when that came first without one; until then it is
   folded under the PR it waits behind ("+N above in its stack"), never listed as waiting. One function derives it
   (`derive`, `shared/pr-stats.ts`) for every metric. Guarded by `tests/pr-stats-metrics.test.ts`.
