28. **One ranking for every workspace search** (`one-ranking-for-every-workspace-search`). Home's search and the
   sidebar view's filter order matches by one rank (`byRank` over `SearchHit.rank`, `shared/search.ts`): a title match
   first (a whole word or word start above a match inside a word), then linked items, branch and PR, then the rest of
   the row. Ties break by score. The sidebar view's filter draws Home's search results
   (invariant 15), so it ranks nothing of its own. The Overseer row keeps its own filter rule
   (`overseerMatches`). No surface ranks workspace matches its own way. One matcher everywhere (`tokenMatch`,
   `shared/match.mjs`, plain JS so the bridge inlines it; Settings search uses it too, invariant 268): the
   workspace panel's section search (Pull requests, Activity; `client/section-search.tsx`) filters with it
   through `filterItems`, and item lists keep their own order, since a section list is a filter, not a ranking.
   Guarded by `tests/filter-rank.test.ts`, `tests/home-beta2.test.ts` and `tests/section-search.test.ts`.
