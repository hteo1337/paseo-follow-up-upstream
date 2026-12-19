874. **The waiting line holds its place** (`the-waiting-line-holds-its-place`). When the workspace tracking a PR waits on
   the developer (its Needs-you item), the PR pane's waiting line and Open workspace join the head's actions row. Home
   knows that before the PR's own read (`waitingForPr`, `shared/home.ts`: the Needs-you item whose PR is this one), so
   a PR opened before its read (`LinkedPane`) draws the head skeleton with that slot already in it, with the real
   row's flex (it grows from a 260 px basis and wraps), and nothing below the head moves when the PR's text lands.
   2026-12-15, asked for when the PR page's deep link measured a layout shift of 0.145 ("the page should feel
   instant", under 0.1); that shift turned out to be the split's first frame (invariant 874.2), and this keeps the
   head's height steady when the read lands. Guarded by `tests/prs-waiting-slot.test.ts`, measured by
   `scripts/screenshots.mjs --only prs-load` (invariant 807).
