309. **A clock stepping back never freezes a cache** (`a-clock-stepping-back-never-freezes-a-cache`). Every cached
   reading's age in `server/` goes through `cacheAge(now, x.at)` (`shared/cache-age.ts`): a reading stamped after now
   (an NTP correction, a VM resumed from a snapshot) is infinitely old, so it is stale and read again, never kept
   "fresh" for as long as the clock stepped back. 2026-12-07: `Inbox.list` refreshed Paseo's directory only when
   `now - cache.at > LIST_FRESH_MS`, so after a step back the agent list froze until the clock caught up; the same
   pattern held in about 20 other caches and backoffs (usage, onboarding, PR workflow, the daemon's gates, the turn
   reads). Guarded by `tests/cache-age.test.ts` (a scan of `server/` for a bare `now - x.at` compared with a limit) and
   `tests/rpc-cached.test.ts` (Inbox.list after the clock steps back an hour; both fail on 2.7.0-rc.0).
