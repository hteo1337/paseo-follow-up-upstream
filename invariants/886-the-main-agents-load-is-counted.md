886. **The main agent's load is counted** (`the-main-agents-load-is-counted`). The main agent's turns started in the
   last hour are counted by what started them (the developer, another agent, Follow-up, other), from the inbox's own
   turn-start classification, with no new read and nothing on the tick (an in-memory hour per agent, capped). The
   counts and the hand-offs waiting are facts: `workspace_status` keeps them with Coordination tips off. The advice is
   a tip: one line in `sync_workspace`'s reply when agent-started turns reach the threshold (agents.json
   `agent_messages_per_hour`, default 12, set with `set_agent_setting`), at most once an hour, never while Coordination
   tips is off, deferring to the developer's own instructions. Above the threshold only, the main agent's line in the
   workspace view adds "20 messages in the last hour · 14 from agents", counted on the reader's clock so it leaves when
   the hour passes; a turn time ahead of the reader's clock (a device behind the host's) counts as now. 2026-12-15, the developer on the coordination design: the main agent's load was invisible; step 3b
   of docs/coordination.md. Guarded by `tests/coordination-load.test.ts`.
