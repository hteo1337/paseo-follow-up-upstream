508. **The usage page sums every host** (`the-usage-page-sums-every-host`). With Follow-up on two hosts or more,
   Follow-up activity's AI part (headline, tile, What it did, When, every line) counts every host's model use: the
   page reads each host's own use through its own copy (`follow.usage-stats` `scope: "host"`) and the mounted copy's
   Activity read merges them (`hosts`, `mergeUsageStats`, `shared/usage-fleet.ts`). Recording and budget guards stay
   per host (invariant 203); the period, bars, meter and switches are the mounted host's; the 5-hour share counts only
   the hosts on its meter account. A host that isn't counted (offline, unread, not seen lately) is named with why,
   never summed as zero; a line's split by host is in its hover, Auto-send's workspaces name their host and write to
   it, and GitHub and Machine name the one host they're about. Agents' `usage_stats` and `activity` sum the other hosts
   as the page last handed them over (`follow.usage-seen`, fresh for `USAGE_SEEN_MS`); workers never call each other.
   One host: unchanged. 2026-12-15, Q287 = A ("usage summed across hosts"). Guarded by `tests/usage-fleet.test.ts`
   (the summed page equals one page over both hosts' records, every period) and `scripts/check-multi-host.mjs --usage`.
