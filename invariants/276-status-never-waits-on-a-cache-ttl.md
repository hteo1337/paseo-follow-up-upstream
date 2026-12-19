276. **Status never waits on a cache TTL** (`status-never-waits-on-a-cache-ttl`). Wherever Follow-up serves an agent's
   running or idle from a copy it keeps (the inbox list's copy of Paseo's agents, `LIST_FRESH_MS`), it reads the status
   live from the shared directory (`DaemonDirectory`, `server/directory.ts`), which lifecycle events patch at once:
   `withLiveStatus` (`shared/agent-load.ts`) over `Directory.status` (`server/inbox-directory.ts`), one map read per
   row (`cached` is indexed once per agent list) and a new object only for a row whose status moved, never a rebuild
   of the copy on every change. So `inbox_list`, Home, the panel, the pill and the agent tree say running the moment
   Paseo's turn starts, on any clock. 2026-12-05 (#506's running-needs render): the list copied the agents before
   another agent's note (sent with `sourceAgentId`) was sent and kept the copy for `LIST_FRESH_MS`, so the note's turn
   starting inside that window never reached the list: the working main agent read idle and "Finished" after
   `agent.turn_started` had already patched the directory to running (the harness slows Follow-up's clock 1000×, so
   there the window outlived the whole render).
   Guarded by `tests/status-never-waits-on-a-cache-ttl.test.ts` and `INVARIANTS`.
