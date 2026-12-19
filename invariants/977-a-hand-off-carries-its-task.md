977. **A hand-off carries its task** (`a-hand-off-carries-its-task`). A new agent whose first prompt names an open
   task by id (the full id or its first 8 characters, as a whole word) is linked to that task: the task lists it
   (`Obligation.linked`, shown by `workspace_status`) and the agent's Paseo metadata says so (`follow-up.task`). The id
   must name exactly one open task of the agent's or its parent's workspace, or one its parent owns; an agent with no
   parent may name any tracked workspace's. A linked agent that isn't a root agent may call `register_pr` and
   `update_obligation` for that one task, re-checked on every call; root agents keep their roles. A `create_agent` or
   `paseo run` brief that names none of the caller's open tasks gets one hook line. The first prompt is read once, at
   the first turn's start, while the agent is live (invariant 1). Hand-offs link their task (`enable_task_links`) turns
   off the link, the tools and the line. 2026-12-16: the only link from a task to its builder was an agent id typed
   into evidence, so a task whose builder had stopped read the same as one still moving, and builders couldn't
   register their own PRs. Guarded by `tests/task-links.test.ts`
   ([docs/workspaces.md](docs/workspaces.md#tasks-obligations)).
