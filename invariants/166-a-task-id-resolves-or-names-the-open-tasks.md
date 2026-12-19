166. **A task id resolves or names the open tasks** (`a-task-id-resolves-or-names-the-open-tasks`). Wherever an agent
   names a task by id (`update_obligation` `id`, `ask_question` `task`), a unique prefix of at least 8 characters is that
   task (`resolveTask`, `shared/task-dup.ts`). Anything else is refused with the open tasks' full ids, titles and status
   (at most 8, then a count), or each task an ambiguous prefix matches, so the next call is right. 2026-11-29 live audit:
   8 calls in an hour failed with "Obligation does not exist" because a context-compaction summary had shortened every
   task id to its first group and the agent kept using it. Guarded by `tests/task-id.test.ts`.
