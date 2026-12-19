430. **A table's head keeps its words** (`a-table-head-keeps-its-words`). A Markdown table drawn as a grid gives each
   column at least its head's longest word (bold, at the table's font size), each short value (12 characters or
   fewer, "121 ms") whole and each longer cell's longest word, plus the cell's padding and border, and shares only the
   rest by its cells' lengths (`columnWidths`, `client/rich-text.tsx`); when the heads' words alone
   don't fit the width, the rows stack (`head  cell` lines) instead. No head cell breaks inside a word at any width.
   2026-12-12, the live review at 1920: the description's table drew its last head as "Chang" over "e"; shares came
   from character counts, so a short column could get fewer px than its bold head word. Guarded by
   `tests/prs-filter-links.test.ts` (every width 300-1400, three font sizes) and `scripts/screenshots.mjs --only
   prs-links` (the pane's table at 1440, 1920 and 2560).
