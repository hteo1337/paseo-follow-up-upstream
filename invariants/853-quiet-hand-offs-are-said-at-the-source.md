853. **Quiet hand-offs are said at the source** (`quiet-hand-offs-are-said-at-the-source`). An agent that owns a task
   handed to it (`workingAgentId`, in any workspace) and ends a turn that did work without updating it or telling another
   agent where it stands hears one line at its Stop hook; the main agent hears, through its due list, of a handed-off
   task whose owner isn't running and which nobody updated for 30 minutes. Both are capped like due tasks and read only
   metadata, so nothing wakes. 2026-12-15: one orchestrator ran about 30 agents in a day, and hand-offs went quiet until
   it looked. Guarded by `tests/coordination.test.ts` ([docs/workspaces.md](docs/workspaces.md#tasks-obligations)).
