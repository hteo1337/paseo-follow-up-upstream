355. **You can always find where you are** (`the-current-row-is-always-drawn`, `the-current-row-is-always-findable`,
   `never-yank-a-list-being-scrolled`). In every list Home's list feeds (Home and the sidebar view), the current row
   (the sidebar view's open chat, Home's selected row) is always drawn: a closed group, a closed project, a Quiet fold,
   a page, Updates' cap and the backlog line draw it under their header (`here: "folded"`), and Display's filters
   (Active, Project, Labels, Show background) draw it quietly (faded) where it would sit, under a header with no count
   when its group is otherwise empty (`here: "filtered"`, `listEntries` `current`, `shared/list-entries.ts`). Counts
   never change for it. A search's results and a status filter list only what was asked for. The row wears a 3 px
   bar in the foreground colour on its left edge (`CurrentMark`, over the blocking bar's place; the accent is for actions); scrolled off, a marker with only its
   name and an arrow sits on the list's top or bottom edge (`CurrentWaypoint`), and a press scrolls there and pulses
   the row once (no pulse with reduced motion). A switch from outside the list (a link, ⌘K, a notification, the list's
   first draw, as a phone's drawer opening) scrolls the row into view, unless the developer scrolled the list in the
   last 2 s or picked the row in it (`mayReveal`, `shared/current-row.ts`). Scroll state lives in the marker's own
   store (`client/current-row.tsx`), so scrolling never redraws the list. 2026-12-08, the developer: "Sometimes I have
   a hard time finding where the workspace that I'm currently in, is in the sidebar"; the open row was a faint fill,
   hidden by a folded Quiet or the Active filter, and nothing pointed at it once scrolled off. Guarded by
   `tests/current-row.test.ts` and `scripts/screenshots.mjs --only sidebar-locate` (review only; writes
   `sidebar-locate-<before|after>.json`).
