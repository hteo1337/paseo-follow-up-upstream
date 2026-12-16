858. **The idle window starts with a clean directory** (`the-idle-window-starts-with-a-clean-directory`). test:scale's
   drain (invariant 2's `drainState`, after the busy window or the send phase) also waits until the worker's directory
   owes no re-read: `DaemonDirectory.pending()` (never read, dirty or the project list stale), written to
   `heartbeat.json`'s `directory` by `onPending` when it flips. A re-read the send phase made due is its work even when
   the governor deferred it by pausing ticks, so it lands before the window. A periodic read nothing owes (the clean
   directory's 10-minute backstop, the plugin list) still counts in the window, so idle polling still shows. 2026-12-15
   (local, a loaded host): ticks paused after the send phase moved the last turn end's dirty re-read past the drain's
   quiet span, and it landed in the idle window: 6 requests in 90 s, 4.0 a minute against 2. Guarded by
   `tests/drain-clean-directory.test.ts` (the real directory and drain: a deferred re-read is not counted, the
   backstop's is).
