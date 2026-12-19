477. **A subscription ends once** (`a-subscription-ends-once`). Every server feed (the workspaces, Needs you, Home,
   Display and PR stats feeds) is served through one helper, `subscription` in `server/subscription.ts`: a synchronous
   handler that returns its cleanup, which Paseo 0.21 calls when the subscriber leaves (getpaseo/paseo#12585), and
   that also runs on the context's `signal` abort, which is all an older host does (it ignores the return value). The
   first of the two ends the subscription and the other does nothing; a subscriber gone before the handler runs starts
   nothing. A feed's `serve` returns that cleanup and never listens on a signal itself. Never an `async` handler: one
   that resolves to `undefined` closes the subscription at once, on every host. 2026-12-15, the Paseo 0.21 review
   (item 9). Guarded by `tests/subscription.test.ts` and `tests/feeds.test.ts`.
