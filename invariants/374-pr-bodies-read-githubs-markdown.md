374. **A PR description reads GitHub's Markdown, never its HTML** (`pr-bodies-read-githubs-markdown`). The one parser
   (`shared/markdown.ts`) reads GitHub's extras a PR body uses: a table (head, rows, alignment from the delimiter row,
   short rows padded) drawn as a grid whose cells wrap, or, when its box gives a column less than `TABLE_MIN_COLUMN`
   (`tableFits`), as stacked rows of "head cell" lines, never a sideways scroll (invariant 155); a task item's box,
   read-only (a checkbox to assistive tech, checked or not, disabled, never pressable); `<details>` with its
   `<summary>` as a fold, closed unless the tag says `open`, its body read as Markdown. `bodyMarkdown` keeps
   `<details>`/`<summary>` (a `<details>` starting its own line), turns `<img>` into an image and `<br>` into a line
   break, drops comments, and drops every other tag with its words kept; those two are the only tags read as
   structure, and nothing is ever rendered as HTML. The one-line view reads a box as ☐/☑, a table as its rows, a fold
   as its summary and words. Every surface on the parser gets the same. Guarded by `tests/pr-markdown.test.ts` and
   `scripts/screenshots.mjs --only prs-markdown`.
