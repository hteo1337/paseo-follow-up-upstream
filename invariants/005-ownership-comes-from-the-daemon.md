5. **Ownership comes from the daemon.** The caller is `context.agent.id` (native tools) or `PASEO_AGENT_ID` checked
   by the daemon (bridge), never a tool argument. Unknown parent membership grants no new scope.
