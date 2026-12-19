335. **GitLab reads load on demand** (`gitlab-reads-load-on-demand`). GitLab merge requests are read by
   `server/gitlab.ts` through `glab api` (argument arrays, `--hostname`, the project path encoded once in
   `shared/forge.ts`) into the same Snapshot as GitHub's PRs (`prWorkflow: "gitlab"`), so every surface, repair and
   wait reads them unchanged. `Github.observe`, the one funnel for PR reads, hands GitLab PRs to it and loads it with a
   dynamic `import()` only when one is observed: nothing imports it statically, so a GitHub-only host never loads it and
   its cold start is unchanged. GitHub's off state, budget, Graphite and deploy check never apply to a GitLab PR, and
   none ships through Graphite (`viaGraphite`). Its reads back off like GitHub's (`dueForRead`; a hot MR with nothing
   changed costs two calls a tick, the MR and its approvals; jobs only while the pipeline runs or moved; discussions while
   one is unresolved, when notesPrint moves, on Refresh or every 10 min, so an approval or a resolve, which move no MR
   field on gitlab.com, shows the next tick: `gitlab-hot-reads-cost-two-calls`) and a failed read never blanks a known MR. An HTTP status comes only from where glab puts one (`HTTP nnn`, or a
   status leading a line), never from a URL in a network error (`glab-status-only-from-glab`). That rule lives once, in
   `server/http-status.ts`, which `glabStatus` and the report's error codes (`server/report-issue-adapter.ts`, which must
   not import `server/gitlab.ts`) both read through (`report-error-status-only-from-the-tool`). A 429 pauses that host like GitHub's out-of-budget
   (`gitlab-rate-limit-pauses-the-host`): last snapshot kept with "GitLab is rate-limiting requests; status as of
   HH:MM UTC" (a Refresh answers at once with it; the line stays in the store, so Home shows it), no read there until
   the pause ends (one
   minute, doubling to 15, at least GitLab's Retry-After when glab prints one). The line is never an unread status
   (`pause-gates-read-the-real-error`): every PR gate (Merge-ready and Needs you, Add reviewers and `noReviewers`, the
   action gates, repairs, sends, triggers, the agent tools' PR rows and the status invariants that mirror them) reads
   `realPrError` (shared/pr-error.ts, no imports) instead of the raw `error`, so during a pause the known status stands
   as on GitHub's out-of-budget; with no pause it is the raw error, so GitHub's output can't move. Display and copies
   keep the raw error. Guarded by `tests/gitlab-writes.test.ts`'s sweep: every `.error` read in shared/ and server/
   outside display, copies and non-PR errors, each exemption with its reason. A Refresh costs three calls an MR and
   one within 30 s of an MR's last read reuses it (`gitlab-refresh-reuses-a-recent-read`). Each GitLab host has its own pace in GitHub's budgets map (one
   governor, keyed per forge host: `paceKey`, shared/poll.ts `Pace`; `gitlab-reads-are-paced-per-host`): 60 calls a
   minute to start, spent a tick at a time; a 429 halves it, quiet minutes that held reads back grow it by a quarter.
   Refresh, foreground reads and writes never wait on it and go first; then hot MRs, then settled ones, longest unread
   first; one held back keeps its last snapshot and shows its age. No setting. A host that sends RateLimit headers
   (gitlab.com: per user, shared with agents' own glab and the browser; read through `glab api -i`) paces background
   reads by them instead: none while Remaining is under `GITLAB_RESERVE` (20), until Reset
   (`gitlab-reads-follow-the-host-budget`); one that sends none keeps the pace and its 429 halving. Writes load it the
   same way (invariant 336).
   Guarded by `tests/gitlab.test.ts` (a fake glab, `FOLLOW_UP_GLAB_BIN`, over `tests/fixtures/glab/`).
