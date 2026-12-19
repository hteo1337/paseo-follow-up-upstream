15. **A search result is the list's own Row** (`search-row-is-the-list-row`). Home's search results render the same
   `Row` as Home's groups (`client/home-list.tsx`), with the hit highlighted in place (title, "› agent", the ask line);
   a match in a field the row doesn't show replaces line 2 with "<Field> · excerpt", so a result is exactly as tall as
   its row. An archived hit is that Row, muted, with the Archive glyph and "Archived". The sidebar view's "Filter
   workspaces" shows what Home's search shows for its query (`sidebar-filter-uses-home-search`): the same rows in the
   same order, from one function (`homeSearchResults` in `shared/search.ts`, over the same documents), as one flat list
   with no group headers, the best match on top, archived hits last, Display's Project and Labels filters not applied;
   only Home's Ask row is left out. The arrows step through the results (the Overseer row first when the query is about
   it) and Enter opens the active one; the active row wears the list's own selected style on desktop and none on touch,
   while the open chat keeps the sidebar's fill. A line under the results says what a search covers ("Searching all
   workspaces", "past your filters" when a Display filter is on; `searchFooter`). With the query empty the list is
   grouped and sorted as before. 2026-11-29, the developer: the filter ranked inside each status
   group, so the closest match sat at the bottom under a lower group. Home's order is the Display setting `home_sort` and the sidebar view's is
   `sidebar_sort` (2.6, seeded once from `home_sort`), each on every device; each surface's Sort writes only its own,
   and `set_display` covers both (`home_sort` alone sets both). The sidebar's order is the shared model re-sorted
   (`resortHome`), never a second build (invariant 141). Guarded by `tests/search-row.test.ts`, `tests/home-beta2.test.ts` and
   `tests/home-sort.test.ts`.
