651. **Resources are the old strip** (`resources-are-the-old-strip`). Wherever the new view shows a workspace's
   resources (the board's band, in the side panel, on a phone and on every desktop width), they are one line: "Spec ↗"
   (opens the spec), then one mark and count per source kind in `LINKED_KINDS` order (`resourceStrip`,
   `shared/resource-strip.ts`; `ResourceStrip`, `client/resource-strip.tsx`). A kind with one item opens it; with more,
   a small list of its items (name, and key where there is one), each one click away, and a Resources link to the
   section. Kinds that don't fit the row's measured width fold, last first, into one "+N" that opens the section; the
   strip never wraps and never names a resource on the band. The side panel and a phone end it with a chevron to the
   whole list (they have no index), and their dock has no Resources tile. A wide board's Resources tile shows only when
   the strip folds, so it never repeats what the strip shows. The developer, 2026-12-09, on round 4's named chips: he
   likes the old view's strip, "the pattern, in the panel and on desktop alike". Guarded by
   `tests/resource-strip.test.ts` (the fold at 368/300/240/160 px, phone sizes) and `tests/view-r-tab.test.ts` (the
   board's strip in the panel and on a phone, +N opening the section).
