261. **A workspace's published word changes only with the sidebar's** (`workspace-state-writes-only-a-change`). On a host
   with workspace metadata (Paseo 0.19 `entityMetadata`) each workspace carries `follow-up.state`
   (`{ v: 1, label, tone }`, the word and tone Follow-up's sidebar shows for its row; none when it has nothing to say),
   and every write is a `workspace_update` to every client. So a word is written only when it changed and stayed
   changed for `SETTLE_MS`, never when the workspace already carries it, never before the first reconcile against
   Paseo's list (a start rewrites nothing that matches), and never on an older host; a key that no longer applies
   (quiet, unfollowed, archived, or carried in by a Transfer) is fixed or removed on the next list read. Built from the
   worker's existing change paths, no timer of its own. The client's presence marker
   (`Symbol.for("paseo.follow-up.state")`) is there exactly while its bundle is loaded, so a reader never shows a key a
   disabled Follow-up left behind. 2026-12-05: another plugin shows Follow-up's word on its rows; issue #503 showed
   what an update to every client costs. Guarded by `tests/workspace-state.test.ts`
   ([docs/workspace-state.md](docs/workspace-state.md)).
