379. **One search over the Pull requests page** (`search-on-the-pull-requests-page`). "/" (and the header's search
   icon, on a phone too) opens one field under the header that matches each PR's title, number, author, repository and
   the name of the tracked Paseo workspace it belongs to (the one its Open workspace opens: `workspaceTitle` beside
   `workspace`, from the same lookup), with the matcher every other search uses (`filterItems`, `tokenMatch`,
   invariant 28). It filters the sections in place (`searchInbox`, `shared/pr-inbox.ts`): each keeps its matches in
   its own order and its count, the sections column and the counts line follow; sections with none are not drawn, All stays the sections column's (never a card unless focused, `drawnSections`) so each
   hit shows once, a row found by a field it doesn't show says which
   ("Workspace · Billing retries", `matchedBy`, as Home's search does, invariant 15), and no match at all says so. Esc clears and closes it. `pr_inbox` takes the same `query` through the same function, so
   an agent sees what the page shows. A custom section's PRs stay in their built-in sections, and its gear says so
   under Edit filter… (`ALSO_ABOVE`). "/" is in the keys sheet, is never Paseo's and means search on Home too.
   Guarded by `tests/pr-search.test.ts`.
