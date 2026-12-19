65. **The stack bar reads at any size** (`stack-bar-reads-at-any-size`). The panel's stack bar draws at most
   `STACK_BAR_BUDGET` marks (`barMarks`, `shared/attention.ts`): one per PR up to it; past it, runs of neighbouring PRs
   in the same state, as wide as their share; when even those are too many, equal slices of the stack, each painted
   its loudest PR. Stack order is kept, a failing PR is never averaged away, every mark is at least 6 px, and on desktop a
   mark opens its loudest PR and names its range; on a phone the bar is one progress bar with no per-mark press (its
   marks are far under 44 pt, and the rows below open every PR). 2026-11-22: 126 PRs drew a dotted 1 px hairline. Guarded by
   `tests/big-stack.test.ts`.
