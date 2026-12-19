474. **The idle reading waits out a settle** (`idle-reading-waits-out-a-settle`). A HeapSettler settle drops RSS
   37-67 MB and RSS climbs back over ~150 s, so a window a settle cuts into or follows closely reads low and noisy
   (2026-12-15, 147 CI readings: settle inside the window median 221 SD 10.8; last settle 0-150 s before 236 SD 7.2;
   over 150 s before or none 240 SD 5-6.6). `scale-check`'s plain idle phase (no `--mix`, no `--burst`) restarts its
   window `SETTLE_CLEAR_MS` (150 s) after the last settle it sees (heartbeat settle times, or an RSS drop of
   `SETTLE_DROP_MB` under the recent max, `settleDrops`), at most `IDLE_EXTRA_WINDOWS` (2) times
   (`phasedWindowStart`), judges only the window's samples, and `scale-diag` says whether the window was clean
   (`idleInPhase`, `idleWindows`, `idleWaitS`). `scale-readings` derives the budget from in-phase readings only
   (`scaleDiagReadings` `inPhase`; readings without the field count), idle drift too; the peak's drift reads every reading. Out-of-
   phase noise had forced the sensitivity pins down to 70 % and ±7 MB (#800); in-phase readings restore 75 % at +20,
   85 % / 90 % per image at +25 / +30 and ±6 MB drift steps. Guarded by `tests/scale-budget.test.ts`.
