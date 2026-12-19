154. **A workspace report files only structure** (`a-workspace-report-files-only-structure`). Report a bug… (the last
   item of the shared row menu, so the panel's ⋯, Home and the sidebar all have it) opens the one Report sheet with an
   "About <workspace>" line (bugs only, removable); the sheet opened from a workspace is about it too. That workspace is
   the report's subject, never its recipient (the report opens a workspace of its own, invariant 263); Send
   carries the workspace id and the prompt tells the agent to pass `workspace_id` to `report_issue`. The agent gets
   Follow-up's view of that workspace locally to diagnose (status, PRs, tasks, questions, agents, recent warnings
   naming it). The public issue gets one "This workspace" section built from structure only (states, counts, timings,
   check and conflict states, error codes; `workspaceSection`, `server/report-issue-adapter.ts`), never a title, goal,
   summary, task or question text, branch or repository name, id or transcript, and that workspace's own text and id
   join the report's redaction list, so a quote in a field or a log line is replaced too. The shared module knows only
   one optional hook (`subject: { param, read }`). 2026-11-28, the developer: "add an option to report a bug straight
   from the follow up panel ... that will also attach the agent data if needed from that workspace"; reports go to a
   public repository and workspaces are often work. Guarded by `tests/report-from-panel.test.ts` (a workspace seeded
   with work-looking text: none of it, nor its id, reaches the body). The local view is bounded like
   `workspace_status` (invariant 63, `every-tool-reply-is-bounded`); bounding changes only what the agent reads, never
   the public section or the redaction list, which still takes every title of the workspace.
