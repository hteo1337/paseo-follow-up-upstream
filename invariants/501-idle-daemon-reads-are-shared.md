501. **Idle daemon reads are shared** (`idle-daemon-reads-are-shared`): one cached read per kind, so the idle worker
   stays well under its request budget (`test:scale`'s 2 a minute; aim at 1 or less); a new idle poll must go through
   it. Paseo's agent, workspace and project lists are `DaemonDirectory`'s (`server/directory.ts`); its plugin list is
   `PluginList`'s (`server/plugin-list.ts`, cached `PLUGIN_LIST_TTL_MS`, concurrent readers join one read, a failed
   read isn't cached and a read that lands late never replaces a newer one). A reader that needs it current (Check
   again, an install's read-back) asks `fresh`; nothing calls the daemon's list methods anywhere else in the worker.
   2026-12-15: four callers read the plugin list on their own and the Progress owner check did so once a minute, ~1
   `plugin.list` a minute, so idle readings sat at the budget's edge (1.8, 2.0) and a client-only PR failed at 2.4.
   Guarded by `tests/idle-requests.test.ts` (30 simulated idle minutes of the worker's readers counted per request
   type, and a sweep of the worker's sources for list reads outside their owner) and `test:scale`.
