202. **Every remove is instant** (`every-remove-is-instant`). Whatever the developer removes (a shown card's ⋯ → Remove,
   the Needs-you x on any workspace item) is gone on the click, everywhere: the click puts it in
   `client/pending-removals.ts` before the request, and every surface reads its workspaces through one overlay,
   `withPendingRemovals` (`shared/optimistic-removals.ts`), applied by the live store and `useWorkspace` beside the
   answers in flight (invariant 138): a card leaves `shownCards`, an item reads dismissed exactly as `server/dismiss.ts`
   records it. A reply keeps it hidden until the server's copy shows it gone (`settledRemovals`, at most
   `CONFIRMED_KEEP_MS`); a refusal drops the entry, so the item is back and the toast says why; one already gone
   elsewhere (`isMoot`) stays gone with nothing to say. Undo is the toast's, so a card's Remove has no confirm step;
   the x keeps its two clicks in place (invariant 59), since a stray click on a small glyph is likelier than on a menu
   item. An agent's ask is the inbox store's own patch (`InboxStore.dismiss`); its Undo puts the row back on the click
   from the row kept at the dismissal, held while the worker's copy still shows that dismissal (same `signedOffAt`). 2026-12-02, the developer: "when removing
   custom panels, it takes a couple seconds instead of being instant": both waited for the request and the next push,
   two round trips over the relay. Amended the same day: Undo and Home's "Nobody's on it" row waited the same way. Undo
   is the same entry in reverse (`restoreNow`, a `restore` entry): the item is back on the click, a card in the place
   it stood (the Undo carries its summary and index, so it draws from a copy that no longer lists it); it settles only
   after the server confirms and its copy shows the item again, so a copy sent before the Undo never takes it away; a
   refused Undo drops the entry and the toast says why. "Nobody's on it" rows have no workspace: the same entries under
   `ISSUES`, read through `withPendingIssues` by the home store's `queue()` (the rows, Needs you's count and the brief
   line), settled by the worker's queue (`settledIssues`). Guarded by `tests/instant-remove.test.ts`, `tests/instant-undo-inbox.test.ts`, `INVARIANTS` and
   `scripts/screenshots.mjs --only instant-remove` (click to gone, and Undo to back, per surface; writes
   `instant-remove.json`).
