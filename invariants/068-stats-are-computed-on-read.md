68. **PR statistics are computed on read** (`stats-are-computed-on-read`). A repository's records are in memory only
   while something reads or syncs them: `StatsStore.open` (`server/pr-stats-store.ts`) loads the file into an LRU of
   `STATS_LOADED_MAX` repositories, each dropped `STATS_KEEP_MS` after its last use, and nothing loads them in case
   they are read. A save goes through `WriteBehind` as parts, each record's bytes encoded once per record object, so a
   page re-encodes only the PRs it changed; a record equal to the stored one keeps the stored object. Guarded by
   `tests/pr-stats-records.test.ts`.
