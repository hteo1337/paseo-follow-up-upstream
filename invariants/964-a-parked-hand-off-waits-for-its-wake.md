964. **A parked hand-off waits for its wake** (`a-parked-hand-off-waits-for-its-wake`). A handed-off task that names
   its wake (open `afterPrs`, or `waiting` with a re-check date ahead) gets no "Hand-off quiet" line until a PR merges
   or closes or the date passes, and then at most once by the due caps. The line's key is the task and its owner with a
   fixed revision: no write and no idle turn of the owner re-arms it; only a new owner does. 2026-12-16: two tasks
   waiting on open PRs, re-check the next day, came back as "Hand-off quiet" every 30 minutes because each write minted
   a new key. Guarded by `tests/coordination.test.ts` ([docs/workspaces.md](docs/workspaces.md#tasks-obligations)).
