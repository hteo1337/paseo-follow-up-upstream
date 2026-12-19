866. **A long list is searchable** (`a-long-list-is-searchable`). A pick list longer than `SEARCH_ABOVE` (8) rows
opens with a search field at its top, focused on the web: the Pull requests page's repository filter and its Stats
view's repository picker (`RepoMenu`, invariant 421) and Dispatch's project and model lists (`Choices`). One hook
and one field serve them all (`usePickList`, `PickSearch`, `client/pick-list.tsx`; the rules in
`shared/pick-list.ts`). Typing keeps the rows whose words hold the query, any case (`matches`: a plain substring, so
"acme" finds the owner and "web" the repository; the field narrows a short list, it doesn't rank a search, so
invariant 28's matcher isn't used). A pinned row (All repositories) always stays first. With a query, the
highlight starts on the first match; the arrows move it, Enter picks it, and Escape clears the query, then closes
(`pickKey`). Rows scroll under the field (`FloatingSurface`'s `header`), inside the window. The pick stays a kept
view choice (invariant 500); the query is never saved. Settings selects are Paseo's own component, out of reach.
2026-12-15, the developer, on a repository menu that ran past the screen: "Make this searchable." Guarded by
`tests/pick-list.test.ts` and `scripts/shots/repo-search.mjs` (`--only repo-search`).
