25. **Tracking waits for a new agent** (`tracking-waits-for-a-new-agent`). Track and session start look for a workspace
   created a moment ago. When the directory lacks it or its agent, they re-list past the tick's agent memo
   (`read({ fresh: "agents", force: true })`, `server/directory.ts`) and retry a bounded number of times
   (`TRACK_RETRY_MS`, `server/daemon.ts`) before "This workspace has no available main agent". The tick's list
   predates an agent created after it, and Paseo can list a just-created agent late. At session open the opening
   agent counts itself instead (invariant 118). Guarded by `tests/track-new-agent.test.ts`.
