71. **A requested verdict reopens an unloaded agent; a waited-for failure is sent once**
   (`a-requested-verdict-reopens-an-unloaded-agent`, `a-waited-for-failure-is-sent-once`). A verdict is one `checks`
   queue message after the agent's turn, even when unloaded (`closed`); Paseo reopens it. An archived workspace, archived agent or
   gone agent cancels, checked again when the message goes (invariant 1's requested-message exception).
   Renamed from `a-watch-never-wakes-a-closed-agent`: closed means unloaded, not ended.
   A failure a repair will carry (main agent, Auto-send on, its checks task queued or out) ends the watch quietly. Guarded by `tests/wait-for-checks.test.ts`.
