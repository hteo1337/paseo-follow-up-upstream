860. **A box's mic can end on its own, and nothing is lost** (`a-dictation-mic-can-end-on-its-own`,
   `a-dropped-connection-never-loses-a-recording`). The recorder is the paseo-dictation plugin's, copied unchanged into
   `client/dictation-kit/` (its README lists the only edits) so it can move into the plugin kit as is; Follow-up's
   layer is `client/dictation-engine.ts`. A mic can end without Done: a phone locks, a call or another app takes it,
   Paseo's phone app goes to the background, the permission goes. Every mic source says so through `openMic`'s
   `onEnded`, and a silence watchdog (awake time only) catches one that just goes quiet; the recording stops there and
   what was said is transcribed and put in the box, with the bar saying why (`EngineView.ended`); with nothing said it's
   an error, never a "Listening…" over a dead mic. Every part is on this device (IndexedDB, Follow-up's own database)
   before it's sent: a hidden page turns what's only in memory into a part (`persist`), Done while the host can't be
   reached keeps asking instead of failing (`offline`, "Saved on this device", but only when every part was kept; a part
   this device couldn't store says to keep the page open, `unsaved`, and that outranks every other note), Cancel drops this device's copies, and
   parts an earlier page left (a reload, a crash) go to the host once a box can reach it and again when the browser is
   back online (`connect`, `recover`); their text waits in the dictation plugin's Settings, and a toast says so. Where
   there's no web mic, the phone app's own recorder (`recordAudio` on the client context, proposed in
   getpaseo/paseo#13375) is used when Paseo offers it (`detectHostRecorder`, `canRecord`); its rejections become words
   by `reason`, never the native message. Paseo's phone app can't save a file from a plugin, so a failed bar there offers Retry, never a
   Download that does nothing (`canSaveFiles`). 2026-12-15, the dictation plugin's phone fixes (its #9 and #10), ported so
   Follow-up's boxes don't keep the bugs they fixed. 2026-12-16: re-synced with its #31 and #32 (each part is kept until
   the host has it, a crash loses seconds and never a part, a recording another tab still makes is never recovered). Guarded by `tests/dictation-kit-session.test.ts`, `tests/dictation-kit-host-mic.test.ts`, `tests/dictation-kit-errors.test.ts` (copied with the recorder) and
   `tests/dictation-boxes.test.ts`.
