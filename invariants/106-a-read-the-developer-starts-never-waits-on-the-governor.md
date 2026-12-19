106. **A read the developer starts never waits on the governor** (`a-read-the-developer-starts-never-waits-on-the-governor`).
   The governor holds background work (invariant 2); a read the developer starts is not background work, so it goes
   while the machine is busy: the PR stats turn-on estimate, the stats page's Refresh and an agent's `pr_stats fresh`
   (`origin: "developer"` through `StatsGate.run`), and a workspace's Refresh or opening its panel (a paused `Engine.run`
   still reads that workspace's PRs, with no discovery, agent reads or sends). GitHub's budget and stats' share still
   bind it; a developer's stats read waits up to `DEVELOPER_SLOT_WAIT_MS` for one in flight and goes before the next
   background read. The turn-on sheet never dead-ends: without a count it says why in plain words and when it can read
   (`estimateBlocked`, `shared/pr-stats-settings.ts`), and Turn on stays live except for a repository the account can't
   read. Every `governor.allowsBackground()` in the worker is listed with why no click goes through it. 2026-11-23: the
   turn-on sheet showed only "Paused while this machine is busy" with Turn on off, and a workspace's Refresh did
   nothing while the machine was busy. Guarded by `tests/developer-reads.test.ts`.
