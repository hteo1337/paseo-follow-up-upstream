439. **Every GitHub request is counted and the developer's come first** (`every-github-request-is-counted`,
   `clicks-first-background-last`, `rest-reads-are-conditional`, `agents-gh-commands-are-counted`). Every request
   Follow-up sends GitHub goes through one recorder (`GithubUsage`, `server/github-usage.ts`) with the path that made it
   (`withGithub`, `GITHUB_PATHS` in `shared/github-usage.ts`: PR checks, deploy check, the Pull requests page, PR
   statistics, Compass, ...), its bucket (REST core, GraphQL, search), the account, its cost (GraphQL's `rateLimit.cost`)
   and its outcome (ok, failed, not modified, held), per minute for 24 hours (`github-usage.json`). A path past
   `WARN_SHARE` (20 %) of its bucket's hourly limit is a warning, read by `follow.github-usage` and the `activity` tool's `cost.github`
   (the Activity page's GitHub section). Every request carries a priority: a client RPC is a click, an agent tool's call is the agent's,
   anything else is background; with under 20 % of a bucket left background requests are held, under 100 everything but
   clicks, and a held request is never sent (`held: true`, which the poller doesn't take for its own budget spent). A
   repeated REST read sends the ETag it got (`if-none-match`), and GitHub's 304 is free: the kept body answers it.
   Agents' own `gh` commands are counted by the provider hook (command words only, never arguments,
   `hook-state/gh-commands.jsonl`, ingested by the worker). The poll-cost test counts REST and failed requests too, so a
   retry loop like 438's fails there. 2026-12-13: Follow-up couldn't say which of its reads spent the budget, and its
   background reads spent the last of it before the developer's click. Guarded by `tests/github-guardrails.test.ts` and
   `tests/github-poll-cost.test.ts` ([docs/prs.md](docs/prs.md#github-usage)).
