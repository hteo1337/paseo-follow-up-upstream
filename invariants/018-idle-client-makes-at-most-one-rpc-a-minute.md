18. **An idle open client makes at most one RPC a minute** (`idle-client-makes-at-most-one-rpc-a-minute`). On Paseo
   0.16 the client subscribes to the worker's feeds (`follow.workspaces-feed`, `follow.inbox-feed`, `follow.home-feed`,
   `follow.display-feed`, and the PR stats page's `follow.pr-stats-feed` while it is on screen) instead of polling. The worker serves each topic once, from state it already holds, and
   pushes only a value that changed: no polling on the server and no per-subscriber timers (`server/feeds.ts`). On
   0.15 (no `client.subscribe`) the client polls as before. Quiet must not mean stale: a feed the worker closes (a
   restart) or refuses polls until it resubscribes and stays subscribed, and a feed that keeps dropping backs off
   instead of looping (`openFeed`, `client/feeds.ts`). Guarded by `tests/idle-rpc.test.ts`
   (ten simulated minutes of the real stores, on both hosts), `tests/feed-recovery.test.ts`, `tests/feeds.test.ts`
   and `npm run test:feeds` (the harness, end to end) ([docs/client.md](docs/client.md#feeds)).
