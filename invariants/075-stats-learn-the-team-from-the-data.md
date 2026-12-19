75. **PR statistics learn the team from the data** (`stats-learn-the-team-from-the-data`). Nothing is built in: the
   team is every person who opened or reviewed a PR in the repository's window, minus bots (by GitHub's type or a
   `[bot]` login) and the repository's ignore list (case-insensitive, `*` wildcard), never anywhere a metric counts.
   An optional filter narrows it to picked people or a GitHub team (`org/slug`, read once a day through the stats
   gate); a token that can't read the team leaves the filter showing everyone and says so in one line ("Can't read the
   team @example/backend with this GitHub token, so this shows everyone."), never a silent empty list. An empty install
   has no repository on and reads nothing. Nor is a working week: "This week" starts and working hours count on the
   zone's usual week (`shared/workweek.ts`: Sun–Thu where the weekend is Friday–Saturday, else Mon–Fri) unless one is
   saved, and the default is never written to `stats.json`, so a new zone moves it.
   Guarded by `tests/pr-stats-service.test.ts` and `tests/pr-stats-metrics.test.ts` ([docs/pr-stats.md](docs/pr-stats.md)).
