221. **Agents are a tree, read without waking anyone** (`agents-as-a-tree`). An agent's subagents are Paseo's
   parentAgentId links: `follow.inbox-list` carries how many live ones each agent has (`subagents`, counted once per
   list from the directory snapshot the worker holds; invariant 316), and opening its "N subagents" row reads `follow.agent-tree` (`Inbox.tree`,
   `agentTree` in `server/inbox.ts`): every live descendant, nested to any depth, from the same snapshot. No daemon
   request and no timeline read (invariant 1); archived and background agents (invariant 9) aren't listed. Any
   subagent opens in the reader, whose Chat reads through `follow.agent-turn`. The "N subagents" row only folds and
   unfolds: the reader keeps what it shows (`readerFor`, `shared/view-r.ts`) and a click leaves the highlight where it
   was, so the highlighted row matches the reader (`rowSelect`); j/k may step onto it and Enter folds it there. The
   agent row above it opens that agent's chat. Guarded by `tests/view-r.test.ts`.
