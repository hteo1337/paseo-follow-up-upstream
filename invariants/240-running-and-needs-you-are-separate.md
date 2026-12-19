240. **Running and needs you are separate** (`running-and-needs-you-are-separate`). Whether a workspace's agents run
   and what it needs from the developer are two facts, worked out once in `buildHome` (`shared/home.ts`): the group
   places a row by what it needs, and `runningIn` counts its running root agents (at least one while it reads busy),
   stamped on every row as `running`. One row per workspace (invariant 279): a workspace in Needs you keeps its other root agents'
   Working and Sending rows off the list, and its row says "· 2 running" after its line, with Working's spinner (`runningMark`,
   `RunningMark` in `client/home-list.tsx`, on Home, the sidebar view and phones); the order inside Needs you doesn't
   move. A group counts its own rows, except Working's filter: **Working lists every running workspace**
   (`working-lists-every-running-workspace`). The Working chip (Home's status row, the sidebar view's strip) counts
   every workspace with a running agent, and picking it lists them all (`arrangeHome`'s `byGroup`: Working's rows plus
   every other row whose `running` is set), a Needs-you row keeping its ask line and "· N running"; the list itself
   still draws each workspace once, in the group of what it needs (invariant 279), and the unfiltered Working header
   counts the rows under it. Needs you, its badge, Catch up's deck and every other group's count are unchanged. A
   summary's "N running" counts the same workspaces (`HomeModel.running`), whichever group they're in. 2026-12-06, the
   developer: they want to see every workspace that's working, even when it also needs them. Whether one agent runs is one rule, `agentRunning`
   (`shared/inbox.ts`), which the new workspace view's Agents row ("2 working", beside its Needs-you count) reads too. 2026-12-03, the developer: "workspaces can also be running and also
   need me. Right now, it's either that or either this". Guarded by `tests/running-and-needs-you.test.ts` and `tests/working-filter.test.ts`.
