163. **An open run speaks before a stated milestone** (`an-open-run-speaks-before-a-stated-milestone`). While an
   outside run is open, the agent line's source is the run ("Ticket 03: Coupon field · 2 of 6 done"), ahead of the
   agent's own `milestone`, so a milestone left from before the run can't contradict it (`NOW_SOURCES`,
   `shared/now.ts`). A finished run gives way to what the agent stated. An idle agent with an open outside ask reads
   "Waiting on your answer to Progress Q1", never "Idle". Guarded by `tests/outside-run.test.ts`.
