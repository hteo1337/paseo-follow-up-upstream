459. **Every version's changes are one press away** (`every-version-s-changes-are-one-press-away`). What's new and
   Settings' update card end a version's curated notes with "See all N changes" when its full list says more than its
   notes (`offersFullList`, `shared/changelog.ts`): it opens the full list in place, by area, a page at a time with
   Show less, through the same paging every long list uses (`usePagedList`'s `showAll` label, `FullList` in
   `client/release-notes.tsx`), never a new surface; the Full changelog link to GitHub stays (invariant 313). The parser
   keeps each `<details>` list as the version's `full` (an archive with version headings in it has none). N is counted
   by code on both sides: the client counts `full` (`fullCount`) and the CHANGELOG's summary reads "All N changes since
   X", written by `release:notes` (`fullSummary`, kept counting by `appendToFull`), rewritten by `--fix-counts`
   (`recount`) and checked by check:notes; lists from before 2.8.0 keep "Full changelog since X". No PR count: it
   counts what users get. 2026-12-14, the developer: the curated notes "don't make it clear just how much we did this
   release", and "Maybe add a toggle to open the full ones straight in the UI popup?". Guarded by
   `tests/notes-full-list.test.ts` (the parser, the label rule, every counted summary in CHANGELOG.md against the
   parsed list, and the script's count).
