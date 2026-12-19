428. **One repository for List and Stats** (`one-repository-for-list-and-stats`). The Pull requests page holds one
   repository for both its views (kept across their screens, `useKept("prs:repo")`), and its header draws the one
   picker (`RepoMenu`): List's with All, Stats' with the repositories that have stats (Stats reads one at a time;
   a list filter on a repository without stats shows the default). Embedded, the Stats page draws no picker of its own
   (`StatsRepoLink`). On desktop Stats keeps the sections column (a press shows that section's list), so switching
   views never moves the header. 2026-12-12, the live review: List and Stats each had a picker, and the header jumped
   left on Stats. Guarded by `tests/prs-design.test.ts`.
