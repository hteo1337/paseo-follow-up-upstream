879. **A fixed step clears the drift window in a few pushes** (`drift-window-clears-after-a-fix`). Main's peak drift
   (`peakDriftVerdict`, `scale-readings --drift`) reads main's readings from the last `DRIFT_HOURS` (3), at least
   `DRIFT_MIN_READINGS` (7) and at most `DRIFT_WINDOW` (15). The window is timed from the newest reading, so a
   recorded file is judged the same way CI judges it. Fewer than `DRIFT_MIN_READINGS` readings give no verdict. The
   budget it judges against stays a constant (`budgets-are-constants`), so a slow creep across many small commits still
   fails: a shorter window reaches the creep's level sooner. 2026-12-15: the window was the last 15 readings, and
   since main's push runs share one concurrency group (about 1.5 readings an hour), the step #851 fixed kept
   `scale-drift` red for about 10 h (13 of 15 readings predated the fix) and blocked releases. Guarded by
   `tests/scale-drift-window.test.ts` (a fixed step clears in at most 4 pushes 40 min apart and within 3 h at
   15 min apart; a 0.25 MB-a-merge creep goes red and stays red; the window's bounds).
