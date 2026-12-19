30. **Memory returns after a burst** (`memory-returns-after-a-burst`). What a busy period grows comes back once the
   worker is quiet again. Under a burst V8 grows its young generation to its cap (128 MB on Node 24) and keeps it, or
   its pages pooled, while anything allocates, and a plain `gc()` returns none of it. `watchMemory`'s `HeapSettler`
   (`server/memory.ts`) runs one memory-reducing collection (`compactHeap`, 60–100 ms) when RSS is 48 MB over where
   the last one left it and the worker has had a quiet minute (the median of its event-loop utilization samples and
   the latest one under 1 %), at most every 2 minutes. The gate reads the minute's typical sample, never its mean, so
   the worker's own periodic work doesn't count as busy. `heartbeat.json`'s `memory` reports RSS, heap, external,
   array buffers, the minute's samples and the last settles every minute. 2026-11-15: the live worker stepped
   232 → 325 → 376 MB over busy periods and never came down. 2026-11-23 to 25: scale-live failed about 1 run in 20
   (gaps 315-342 MB): the worker's ticks spike once or twice a minute (6-12 % over a 0.1-0.3 % floor), so a quiet
   minute's mean read 1.2-1.6 % and the settle ran 98-133 s into a 180 s gap or not at all. Guarded by
   `tests/memory-settle.test.ts` (harness traces of a quiet gap and a burst) and `test:scale:live`'s `--cycles`
   (`burstReturnVerdict`, enforced; its `scale-burst-diag` line shows each gap's samples, settles and minutes).
   **A burst's return is judged against the run** (`burst-return-is-judged-against-the-run`): the settler's floor after
   the bursts may sit at most `BURST_RETURN_GROWTH_MB` over the worker's own settled RSS before the first burst
   (the last settle the heartbeat reports, else the settler's floor), never an absolute level, which moves with the runner. 2026-11-27: the
   absolute 260 MB on the gap's median failed a client-only PR at 270 while the same server code read 219-271 across
   CI runs, and `--leak-mb-per-min <n>` is the synthetic leak that proves it still fails. Since 2026-12-15 both sides
   are settles (the after side was the gap's lower quartile until then; see the settle-to-settle invariant).
   **A burst's return always has a baseline** (`burst-return-has-a-baseline`): with no settle before the first burst
   the baseline is the settler's floor (`HeapSettler.floor()`, heartbeat.json's `floorMb`: the lowest RSS since
   start-up's compaction or the last settle, where the settler measures growth from), and a run with neither fails as
   unmeasured (`noBaseline`); no fixed fallback level exists. 2026-12-18: the settler settles only 48 MB over its floor,
   so a settle before the bursts was chance, and a run without one was judged against an absolute 260 MB: #978 failed
   at 263 while its base, back to back on the same host, read gap medians of 265 and 276. Guarded by
   `tests/scale-budget.test.ts` (a base and a head over 260 with no settle pass on their floors; memory kept over the
   budget, or no baseline at all, fails) and `tests/memory-settle.test.ts` (the floor is reported).
   **The first quiet minute after a burst settles** (`settle-after-a-burst`): after a minute whose median sample was
   busy (2 % or more: at 1 % the worker's own periodic spikes made a quiet minute one, and the rule fired through idle), the quiet gate's first opening runs one settle when RSS is 8 MB (the futility margin) over the
   floor, short of the 48 MB growth trigger; never forced, once per busy period, `minGapMs` and the futility doubling
   apply. 2026-12-18 scale-live on #978 (run 50214581935): V8 gave the last burst back on its own (469 → 255 MB) and the
   quiet worker regrew to 272, under the 225 + 48 trigger, so 45 MB the burst grew stayed and the check judged a trough
   no collection had touched. Guarded by `tests/memory-settle.test.ts` (the rule, quiet regrowth and the worker's own
   spikes don't trigger it) and `tests/scale-budget.test.ts` (that run replayed through `HeapSettler`: the growth-only
   rule leaves the gap unsettled and fails; the new rule settles it and it passes settle to settle).
