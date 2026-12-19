118. **An agent's first session gets its tools** (`an-agent-s-first-session-gets-its-tools`). A brand-new agent's
   first session gets what any later session would: a main agent in a workspace Follow-up follows by default gets the
   follow_* tools and the bridge, and its workspace is tracked with it as the main agent from that session. Paseo runs
   the `agent.session_open` hook while it is still creating the agent, before the agent is in its own list, so session
   open passes the opening agent to discovery (`discover(..., opening)`, `OpeningAgent` in `server/daemon.ts`), which
   counts it as a candidate and skips the re-listing of invariant 25 (no re-listing could find it there; it only delayed
   the agent's start). No return in the session_open hook hands out the bridge without the tools. Before, discovery
   found no agent, and the hook returned the bridge alone: no tools until the next session. Guarded by
   `tests/first-session-tools.test.ts` and `scripts/check-native-tools.mjs` (`npm run test:native`, the real host).
