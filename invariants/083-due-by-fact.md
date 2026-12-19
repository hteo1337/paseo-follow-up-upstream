83. **Due by fact** (`due-by-fact`). Every open task knows what moves it, and none is "Manual": its `afterPrs`
   reaching `dependencyStage` (or one closing unmerged), else a re-check date (the agent's `recheck`, else 3 days after
   its last update). A task blocked on a question the developer answered or closed is the agent's again
   (`waitsOnDeveloper`, `coveredBy`): it comes due at the answer ("Due · Q7 answered"), whatever its PRs say, and gets
   no default re-check while it waits; one still waiting on an open question stays exempt. A due task is a nudge to its owner at the turn end (the reply to its `sync_workspace` or `needs_you`, else the Stop hook; invariant 246): at most 3 a turn end, each at most twice for
   the same fact and once a day, zero words when nothing is due (`taskDue`, `pickNudges`, `shared/task-due.ts`). It is
   never an auto-send and never a done: two unanswered nudges make it stale, still listed, and only a supersede by id
   waives a task for the agent. Finished tasks leave storage 30 days after `finishedAt` unless something still reads
   them (`pruneBlocked`). 2026-11-22, live: 104 open tasks, half unchanged for over 5 days; 35 had every PR merged (22
   deployed) and nobody ran the check, because the tool text said tasks are manual unless the developer asked for
   timing. No text an agent reads calls a task manual either: the skill (`skills/follow-up/SKILL.md`), tool, hook,
   overseer and recovery text, OVERVIEW and PRODUCT say what the tool says (2026-11-23: the skill still said "Tasks are
   manual unless explicitly scheduled", so agents read two rules; `tests/no-manual-tasks.test.ts`, scoped to "manual" in
   a sentence about tasks or triggers). Guarded by `tests/due-by-fact.test.ts` and `INVARIANTS`
   ([docs/workspaces.md](docs/workspaces.md)).
