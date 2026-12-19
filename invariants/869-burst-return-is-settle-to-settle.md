869. **A burst's return is judged settle to settle** (`burst-return-is-settle-to-settle`). test:scale:live's
   burst-return gate (invariant 30, `burstReturnVerdict`) judges the HeapSettler's floor after the bursts (the lowest
   settle `after` from the last gap on, `burstSettleMb`) against its settle before the first burst, the same measure on
   both sides; a last gap with no settle is judged at its lowest sample instead (`noSettle`, invariant
   `burst-return-reads-a-return-without-a-settle`), and the gap's lower quartile and gap medians are only reported. `BURST_RETURN_GROWTH_MB` is derived from main's recorded runs (`tests/fixtures/ci-burst-settle.txt`): their
   median plus `BURST_SETTLE_SDS` standard deviations. 2026-12-15: after a gap's settle the worker's quiet periodic work
   regrows RSS 60-90 MB within ~2 minutes, so the quartile moved with when the settle landed: main read 31-79 MB and
   #827 (docs and scripts only) failed at 81 against 75, while the same runs read 2-22 MB settle to settle (31 MB
   budget). Guarded by `tests/scale-budget.test.ts` (the fixture's runs pass, memory kept just over the budget, a
   3 MB/min leak and memory kept without a settle fail).
