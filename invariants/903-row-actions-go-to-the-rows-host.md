903. **Row actions go to the row's host** (`row-actions-go-to-the-rows-host`). With two hosts or more, every action
   on a row of Home, Catch up or the sidebar view reaches the host that owns the row, never the mounted one just
   because it is mounted. The one question store (`client/context-source.ts`) is the fleet's while a fleet is drawn
   (`setFleetRouter` sets it), so an answer's Read, Reply, Make a task, Ask again and More context go to the copy
   that holds the question (`ownerOfQuestion`); with no fleet it is the mounted copy's own. No client surface calls
   Paseo's own `useRpc`: each imports `useRoutedRpc as useRpc` from `client/fleet.ts`, which is that call unchanged
   with no fleet drawn and sends a call about another host's workspace or agent to that host's copy. A rebuilt fleet
   reads each copy's questions once. 2026-12-16, issue 882: "Read runs on the host that owns the question, and the
   answer is marked read there". Guarded by `tests/row-actions-own-host.test.ts` (see also
   `fleet-sources-route-to-the-owner`, invariant 363).
