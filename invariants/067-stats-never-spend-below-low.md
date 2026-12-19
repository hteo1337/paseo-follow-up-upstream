67. **PR statistics never spend below low** (`stats-never-spend-below-low`, `stats-stay-in-their-slice`,
   `stats-wait-for-the-governor`, `stats-take-one-slot`, `stats-feed-the-shared-budget`). PR statistics are the least
   important thing Follow-up reads from GitHub, so every stats request (page or follow-up) goes through one gate,
   `StatsGate.run` (`server/pr-stats-gate.ts`), which sends nothing unless the governor allows background work (a read
   the developer starts skips only this, invariant 106), the
   account's budget tier is `normal` (≥ 40 % of the limit left; stats stop at `low`, far above invariant 60's 20 %
   reserve), the stats spending of the rolling hour plus the next page's expected cost stays inside the slice (5 % of
   the limit by default), and no other stats request is in flight (worker-wide). Every answer's `rateLimit` moves the
   same per-owner budget the PR poller reads (`Github.noteRateLimit`; a refusal, `Github.noteLimited`), so a burst
   either one sees throttles both; the poller doesn't count stats' cost as its own. A refused run stores why and until
   when. Guarded by `tests/pr-stats-gate.test.ts` (zero requests in each closed case) and
   `tests/pr-stats-budget.test.ts` (six hours of syncs on a 3,250-PR repository: no rolling hour past the slice)
   ([docs/pr-stats.md](docs/pr-stats.md)).
