391. **A turn costs its own delta** (`a-turn-costs-its-own-delta`). Paseo's agent snapshot carries
   `lastUsage.totalCostUsd`, a running total for the agent's query, so a turn Follow-up started costs the change across
   it: the total read at the turn's start (one snapshot read, only for a turn `turnCause` says Follow-up started) taken
   from the one at its end (`turnRow`, `server/turn-usage.ts`; the row says `costFrom: "delta"`). No total at either
   end, a smaller one at the end (a resumed or compacted query restarts it) or no change: uncosted, never $0. An
   agent-turn row without the mark is from before and reads as uncosted (`parseUsageLine`); its total also held turns
   Follow-up didn't start, so nothing is back-filled. An uncosted call never reads as $0: every dollar total covers
   priced calls and says how many it covers ("$1.20 at API prices for 3 of 5 calls", `priceWords`), and the 5-hour
   share leaves them out and reads "At least N%". 2026-12-10, live QA of 2.8.0-beta.0: the usage page priced agent
   turns about a thousand times too high. Guarded by `tests/turn-cost-delta.test.ts` and `tests/usage-stats.test.ts`.
