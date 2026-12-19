180. **The view draws before its read** (`the-view-draws-before-its-read`). Every surface that draws the workspace view
   (the side panel, the tab, Home's open row) draws it at once from what the client holds: the last full read of this
   workspace in the app session (kept `DETAIL_KEEP_MS` after its view closes, read again in the background), else the
   list copy shaped as a full workspace (`provisionalWorkspace`, `shared/list.ts`), whose dropped fields hold values
   that draw nothing, never something false. While it draws the list copy (`useWorkspace`'s `partial`, the
   `DetailPending` context), a spot that shows a detail the list leaves out draws a skeleton shaped like it, as tall as
   its text (`SkeletonText`, `client/motion.tsx`): a due or stale task's note, an opened task's note, the next message's
   text; the PR and question sheets open when the read lands. Needs you, the header's live line, the status, repairs,
   the message strip and the task rows read the same from the list copy as from the read, so nothing moves when it
   lands. The one-block skeleton is gone: only with no copy at all (the app just started) does the view draw its own
   shape in skeleton rows. A failed read keeps what is drawn and says so in the header. No poll, no new read
   (invariant 150). 2026-11-29: the server read was fast, yet a big workspace's view showed one grey block for a
   couple of seconds: the client held the whole view behind that reply's trip, parse and first draw. Guarded by `tests/view-first-frame.test.ts`.
