398. **The Pull requests page opens on its last list** (`the-pr-page-opens-on-its-last-list`). With the feature on,
   opening the page draws the last list at once, with when it was read ("Updated 5m ago"), and reads again in place,
   even right after the worker started (an install, a reload, an idle unload). The last full search is saved behind the
   reply to `pr-inbox-cache.json` (`PrInbox.persist`, through `WriteBehind`): its copy and each account's last answer
   (invariant 394's per-account rule survives a restart). A saved copy is shown only for the accounts and custom
   section filters it was read with (`savedSig`); another account or filter drops it, never showing another list. The
   worker keeps it warm (`PrInbox.warm`) every `BADGE_MS` from a minute after start-up, page opened or not, as
   background work (it waits while the governor holds it); the badge reads on the same cadence. Off, nothing loads,
   reads or is saved. The accounts' searches run side by side, so a read costs the slowest account, not their sum.
   2026-12-10, on 2.8.0-beta.1: after every worker start the page sat on "Not read yet · Reading your pull requests
   from GitHub…" for the whole first search, measured 16-20 s (two accounts searched one after the other, 6.5-10 s
   each for the per-PR checks, threads and reviews of about 100 PRs), because the copy lived in memory only and nothing
   read before the page opened. The other pages that draw GitHub data read stored copies already (PR statistics from
   their records, invariant 68; Home's PR facts from the workspaces' snapshots). Guarded by
   `tests/pr-page-instant.test.ts` and `tests/pr-inbox-server.test.ts`.
