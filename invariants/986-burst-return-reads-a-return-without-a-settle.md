986. **A burst's return without a settle is read at the gap's trough** (`burst-return-reads-a-return-without-a-settle`).
   test:scale:live's burst-return gate (`memory-returns-after-a-burst`, `burst-return-is-settle-to-settle`, `burstReturnVerdict`) never fails a last gap only
   because it has no HeapSettler settle: the settler runs only once RSS is 48 MB over its last settle, and a gap whose
   memory came back without it owes no settle. Such a gap is judged at its lowest sample (`troughMb`, `returnFrom:
   "trough"`) over the pre-burst baseline, against the same `BURST_RETURN_GROWTH_MB`. A trough is RSS itself, never below
   what a compaction leaves, so memory kept with no settle (the 2.1.0-beta.2 bug, a leak) still fails. 2026-12-16/17:
   scale-live failed "No HeapSettler settle in the quiet gap after the last burst" in about 1 run in 12, main with no PR
   code among them: V8 gave the burst back on its own ~20 s into the last gap (473 → 230 MB) and the gap never again
   reached the settler's trigger, so the settler rightly did nothing (troughs 13-16 MB over the baseline). Guarded by
   `tests/scale-budget.test.ts` (the three runs' recorded gaps, `tests/fixtures/ci-burst-no-settle.json`, pass; replayed
   through `HeapSettler` they owe no settle; the same gaps with the burst kept, or kept just over the budget, fail).
   Since 2026-12-18 (`settle-after-a-burst`) a burst that leaves RSS 8 MB or more over the floor gets a settle on the
   first quiet minute, so a gap without one came back within that margin; a trough over the budget with no settle fails
   as a missed settle, not as memory the burst kept.
