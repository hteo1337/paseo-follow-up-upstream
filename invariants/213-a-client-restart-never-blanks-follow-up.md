213. **A client restart never blanks Follow-up** (`a-client-restart-never-blanks-follow-up`). Paseo stops and starts a
   plugin's client on a plugin reload, and on Paseo 0.19.0 to 0.20.2's web app on every popstate navigation (browser
   Back, Workspace Switcher's fallback when the row isn't in Paseo's sidebar). From 0.20.3 a popstate keeps the client
   running (getpaseo/paseo#11916, #12521), and the harness holds it to that: no stop, no blank frame. From 0.21.0 a
   client lives as long as its host id, so a connection failover or swap (relay to direct, a reconnect) keeps it running
   too (getpaseo/paseo#12827); before 0.21 it restarted the client. A plugin reload still restarts it on every version,
   so the last-known draw stays. The new client's stores (the tracked list,
   Needs you, Home's feed values, the Display document, Paseo's workspace list that registers the header buttons) draw
   what the last client kept on their first frame, and the feeds' first events replace it. Kept in sessionStorage
   (`client/last-known.ts`; record, bounds and checks in `shared/last-known.ts`): written when the client stops (first,
   before any store stops) and when the page hides, never on a push; at most `LAST_KNOWN_MAX_CHARS` per store (past it
   the store keeps nothing), older than `LAST_KNOWN_MAX_AGE_MS` or of another shape is not drawn, every storage failure
   draws as before; with two hosts on one page each copy keeps and draws only its own host's records once it knows its
   host (`a-restart-with-two-hosts-draws-every-host`). A record names its host (a surface's
   `host.id`, else the `/h/<serverId>/` route at start), and a client that knows its host draws only its own host's
   records, so switching hosts in one page never draws the last host's lists. 2026-12-03, the developer: "when switching workspaces sometimes it turns
   off follow-up for a few seconds"; the harness measured the header button, pill and timeline card gone for ~300 ms on
   each restart with local answers, seconds on a busy host. Guarded by `tests/last-known.test.ts`,
   `scripts/screenshots.mjs --only restart` and `INVARIANTS` ([docs/client.md](docs/client.md#a-client-restart)).
