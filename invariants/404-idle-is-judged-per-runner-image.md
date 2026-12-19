404. **Idle is judged per runner image** (`idle-is-judged-per-runner-image`). CI's pool runs more than one runner
   image, and they read differently at idle: 2026-12-10, v24.22.3 on kernel 7.0.0-1020-azure read 236.5 MB and every
   other image (v24.23.0 on 7.0.0-1024-azure and -1021-aws, v24.22.3 on 7.0.0-1018-aws) 228, on the same trees (paired
   probes read every tree alike). A 15-reading median of the mix moves ~7 MB on which image main drew, so
   `scale-drift` failed at -10 with no code step. Every reading carries its image (`runnerImage`: `runner.node` and
   `runner.kernel` from `scale-diag`), the idle fixture's second column holds it, and `scale-readings --drift` prints it
   next to each reading. An image with at least `MIN_READINGS` readings in the fixture has its own entry in
   `CI_IDLE_IMAGES` and is judged against its own median at `imageDriftLimitMb` (3 standard errors of its 15-reading
   median), never under the pooled limit (`imageLimitMb`; 2026-12-16, #929 review: capped readings are whole MB, so a
   MAD of 1 MB gave a 1.5 MB limit that measured rounding, not the runner; a +5 MB step on the image still goes red). Every image together is judged in the pooled window against `CI_IDLE_P50_MB` at `DRIFT_LIMIT_MB`, the
   two-image gap plus the mix's window spread (3 + 0.8 = 3.8 MB under the young-generation cap, invariant 919.2; 10.7
   uncapped). An image with fewer readings has no verdict of its
   own and counts only in the pooled window, and the log says so: a new image rolling out starts quiet instead of red,
   and gets its entry at the next re-derivation. 2026-12-16: v24.22.3 7.0.0-1020-azure has 33 of the 36 capped
   readings, so it has its own verdict again, judged at the pooled floor (3.8 MB); the other images count only in the
   pooled window. The per-run idle budget stays one number for every
   image (231 MB, capped in-phase readings only, invariants 474 and 919.2): +10 MB fails nearly every run, +15 every run;
   smaller steps are the drift check's. Guarded by `tests/scale-budget.test.ts` (no fixture window fires any verdict; a window wholly
   on either image group or on a new image stays quiet; ±6 MB on the known image (a synthetic entry if the fixture has none) and ±12 MB on every image fire; the
   job log names each reading's image and the image that moved).
