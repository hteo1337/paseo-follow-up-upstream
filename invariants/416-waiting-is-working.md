416. **Waiting is working** (`waiting-is-working`). An agent whose turn ended but that still waits on work it started
   is at work, wherever Follow-up asks whether it is busy. Paseo 0.21 shows it Waiting: its lifecycle status stays
   "idle", it carries `waitingOn` (its background work plus the agents it awaits a finish from), and its workspace's
   status reads `waiting`. One count decides it, `waitingCount` (`shared/agent-load.ts`: the larger of
   `backgroundCount` and `waitingOn`, 0 for an agent in error or closed), read by `isLive` and `liveStatus` (so the
   inbox's finish reads "running" and no "finished" shows), `observe` (the workspace stays busy for Done and "all
   work finished"), the browser line, Make main agent and `recoveryCollectable`; a workspace status is busy through
   `workspaceBusy` (`running` or `waiting`), so Archive's confirm still says an agent is working in it. Two limits:
   only the main agent's own background job holds a repair (Q96 = A, invariant 56: an agent it awaits never does),
   and `isLoaded` never reads `waitingOn`, since waiting on another agent says nothing about this one's runtime
   (invariant 1). The inbox rows carry the count as `backgroundWork`, so `background-work-is-running` in
   `rowViolations` guards it too. 2026-12-11, the Paseo 0.21 review: an agent waiting only on agents it started read
   idle, and a Waiting workspace's Archive dropped the warning, because every check read only background work or
   `status === "running"`. Guarded by `tests/waiting-status.test.ts`.
