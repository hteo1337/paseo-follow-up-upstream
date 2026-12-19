907. **The agents pill counts the whole tree** (`the-agents-pill-counts-the-whole-tree`). A chat with subagents gets one
   Follow-up pill whose counts cover every agent under it at every depth, never only its direct children, in Paseo's
   own words, marks and order (`shared/agent-tree.ts`); this chat's own ask counts as one more "needs input". Its label
   is the most urgent state and stays within Paseo's plugin-pill cap (`PILL_LABEL_MAX`, in any language: a translation
   too long keeps the number). The counts come from the list the pill already polls (`subagents[id].states`), and the
   tree's lines from the store or the transcript tail on disk, read only while the tree is open and cached by size and
   mtime (`server/agent-tree-lines.ts`): no model call, never through the daemon, so nothing is woken (invariant 1).
   Beside Paseo's own subagents pill (the default) it shows only when something needs the developer, so no count is
   said twice; standing in for Paseo's pill is the developer's pick in Paseo, off by default and offered once. Agents
   read the same tree with `agent_tree`. 2026-12-15, the developer: "I want to be able to, when clicking on it, see a
   whole tree of agents with... maybe a bit more context about what they're doing", and "is replacing this an option? I
   want it to be an option"; 2026-12-16 the developer picked one pill (option A). Guarded by `tests/agent-tree.test.ts`
   (counts every level from the worker's snapshot; a permission two levels down counted; label within the cap for every
   state and count; never twice beside Paseo's pill; lines read the transcript once and again only when it changed, the
   store's line first).
