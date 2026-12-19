401. **Home covers every host** (`home-covers-every-host`). With two hosts or more Home (its list, detail pane, strip,
   brief line), the Catch up it draws and the sidebar rows' badges read one merged set of sources over every host, on
   every route, as the sidebar view does (invariant 356): each takes its sources through `WithFleet`
   (`client/fleet-view.tsx`), the one gate, which hands the copy's own sources object, unchanged, with one host. Every
   action goes through the copy that owns the row: the stores route by workspace or agent id, `useRoutedRpc` reroutes
   Home's and Catch up's RPCs, `useAgentLive` reads and answers an agent on its own host (`ownerPaseoForAgent`), and
   Home's navigation opens another host's agent or workspace there (`fleetNavigation`, `serverId`). A host down, a host
   without Follow-up and a host with nothing draw as in the sidebar view, with the same foot lines under Home's list.
   The developer-level parts (the brief, the Assistant panel, Compass, the queue, PR stats, usage) stay the mounted
   copy's until the lead host (stage 3). The Pull requests page reads every host's copy and merges them (one-pull-requests-page-over-every-host). Guarded by `tests/fleet-home.test.ts`.
