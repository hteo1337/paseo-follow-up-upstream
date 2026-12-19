290. **A delta feed heals itself** (`a-delta-feed-heals-itself`). What a client holds never falls behind the worker
   for good, and no surface keeps drawing a row the worker dropped. The workspaces feed sends deltas (invariant 253),
   and a delta is right only on the copy it was made from, so every diff names the revision it starts from (`since`,
   `ListCache.answer`): a client holding an older revision, or none, reads the list whole once (`resync`,
   `client/live.tsx`), and a delta older than what it holds is skipped. A push that didn't go out leaves the subscriber's
   next push whole, and a feed's first value goes out through the same serialized pass as every change
   (`server/feeds.ts`, `ValueFeed` and `WorkspacesFeed`), so it never lands after a newer one. A full read
   (`follow.get`) names the list revision it was answered at (`ListCache.revisionAt`): the live store never lets an
   older read replace its list copy, and the open view re-reads when its list copy changed at a later revision
   (`detailBehind`, `shared/list.ts`; the store's `revisionOf`), never by `updatedAt`, which another plugin's row, a
   dismissal or a read stamp doesn't move. An action on a row that is already gone never fails silently: `follow.alert-act`
   answers `gone`, a moot Remove reconciles, and both read every list whole (`resyncLists`) and say so in plain words.
   2026-12-06 (2.7.0-beta.19, live): the workspace view drew two "Deferred message not sent" rows, one of them a key
   neither Defer nor the worker held any more, and its Dismiss failed with nothing on screen; alert changes never moved
   `updatedAt`, so the view never read the workspace again. Guarded by `tests/feed-heals.test.ts`.
