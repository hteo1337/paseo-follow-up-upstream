78. **The brief has one timer** (`the-brief-has-one-timer`). The sweep runs once each workday at the sweep time in the
   developer's zone (from the worker's existing 15 s loop, `LinearQueue.tick`, no timer of its own, waiting while the
   governor is tight), when the brief opens on a snapshot older than 6 h, on Sweep now, and once for the ranker on a
   fresh install; nothing else reads Linear on a schedule. The sources check (mcpproxy asked again) rides the same
   loop, once a workday after the sweep time, and so does Compass's morning read (`Compass.tick`), which brings this
   week's plan too: Find it for me's own daily search is gone (folded into Compass). Compass's daytime read rides the
   same loop: every `compass.cadence` (Off, 1, 2 or 4 h; default 2 h) only while an app client is open (a subscriber on
   the home feed, or on Paseo 0.15 a priorities poll in the last 2 minutes), on workdays 08:00-20:00 in the
   developer's zone, waiting while the governor is tight; with the app closed nothing is read on a schedule. The zone is the setting's, else the developer's device's,
   else the host's, and the workdays are that zone's usual week (`clockFor`); no fixed zone or week is built in
   (2026-11-22: the ranker's window was hard-wired to one zone's Sunday-to-Thursday). Guarded by
   `tests/linear-queue.test.ts`, `tests/ranker.test.ts` and `tests/compass-suggestions.test.ts`.
