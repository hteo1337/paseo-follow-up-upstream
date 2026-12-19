329. **A PR's threads ride its description's read** (`pr-threads-ride-the-description-read`). The pane reads a PR's
   review threads (the first 50, 30 comments each) in the same GraphQL request as its description (`detailQuery`,
   `server/pr-inbox.ts`): 1 point measured, the same as the description alone, so opening a PR costs what it did. The
   read is kept per head and per the list's update time (a new comment moves it), and a write updates it in place, so
   a reply or resolve never reads again. Past 50 threads, the next page is read only on ask (`follow.pr-detail` with
   `after`, `pr_detail`'s `threads_after`). The list's own search is unchanged. The PR number is written into the
   query: variables travel as strings, and GitHub refuses a string for an `Int`. Guarded by `tests/pr-threads.test.ts`.
