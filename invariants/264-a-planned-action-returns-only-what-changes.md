264. **A planned action returns only what changes** (`a-planned-action-returns-only-what-changes`). A planned agent
   action's dry run shows the rows its change touches as they are now (`touchedBefore`, `shared/plan-change.ts`: list
   rows the input names by repo, id or key, fields it sets by name, and a count of the rest), and its confirm answers
   with each value that changed, before → after, against the read just before it ran (`confirmedResult`, keyed rows
   matched by key, at most `PLAN_CHANGES_MAX`). A before or a result under `PLAN_WHOLE_MAX` is shown whole, as before.
   Every planned tool that is one developer RPC goes through `runRpc`, so none echoes a whole config; the hand-written
   plans already name only their change (from → to). 2026-12-05, the developer: setting 16 repositories to No review
   echoed the whole Shipping PRs config (every repository) twice per change; on 24 repositories a set_pr_workflow
   assign's dry run is now about 1,000 characters and its confirm about 500, against 11,800 each. Guarded by
   `tests/plan-change.test.ts`.
