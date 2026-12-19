424. **A block has content** (`a-block-has-content`). A labelled block in the Pull requests pane (`Block`,
   `client/pr-detail.tsx`) whose children draw nothing (`drawsSomething`: null, false, undefined and "" at any depth)
   draws nothing, never a bare head; a block's content is null when empty, never an empty wrapper (the Status lines).
   2026-12-12, the live review: a PR waiting on the developer's review, with no status line and no Merge when ready,
   showed STATUS with nothing under it. Guarded by `tests/prs-filter-links.test.ts`.
