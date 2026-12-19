316. **A subagent count is the tree's** (`a-subagent-count-is-the-tree-s`). How many subagents an agent has doesn't
   depend on its own run state, or on whether the Needs-you inbox is on. `follow.inbox-list` carries every agent's
   counts apart from its rows (`subagents`: `live` and `all` per agent id, `subagentCounts` in `server/inbox.ts`, from
   the directory snapshot and live status `follow.agent-tree` reads), and every surface that counts subagents reads
   that map through `subagentsOf` (`shared/inbox.ts`): the Agents tab's "N subagents" and "Show all N" rows and the
   Agents section's header (`sectionSummary`). An inbox row never carries a count: a row exists only while its agent is
   flagged, running or signed off today. 2026-12-08, the developer, on 2.7.2: the Agents tab showed "Main agent" with
   "19 subagents" while it ran; once it went idle the row vanished, not even Show all, though its subagents still ran,
   and it came back on the main agent's next turn. Guarded by `tests/subagents-idle-parent.test.ts` and `INVARIANTS`.
