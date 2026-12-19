212. **A waiting task names its blocker** (`a-waiting-task-names-its-blocker`). A waiting task's line is derived from
   what it already stores, never from a field the agent fills in: the agent recorded on it (`workingAgentId`, not the
   main agent), named only while it runs ("Waiting on Copy pass · working"), then its PRs and stage ("after #232
   merges") or its re-check date. `workingAgentId` stays after an agent finishes, so an idle, closed, archived or
   unlisted agent isn't named: the PR or re-check label alone, as before. One function, `waitingOn`
   (`shared/task-status.ts`), words the task row, the Task sheet and the live line. Guarded by
   `tests/waiting-task-blocker.test.ts` and `INVARIANTS` ([docs/workspaces.md](docs/workspaces.md)).
