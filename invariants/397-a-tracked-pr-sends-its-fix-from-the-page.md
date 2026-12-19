397. **A tracked PR sends its fix from the page** (`a-tracked-pr-sends-its-fix-from-the-page`). A PR on the Pull
   requests page whose workspace has a repair queued about it (`repair`, `repairOf` in `server/pr-send-fix.ts`: the
   pending repair batch's tasks that target it, read from stored state at every view) offers Send fix: the row's
   primary on Returned to you and on Waiting on others with failed checks, and Send fix to its agent in the pane beside
   Open workspace. One click sends the workspace's queued message to its main agent, the same send as Send now and
   `send_repairs` (`engine.sendPending`); a selection's Send fix N sends each workspace's message once. Agents do it
   through `pr_batch` `send_fix` with its dry run and confirm, and `pr_inbox` lists it with `repair`. Someone else's PR,
   an untracked one or one with nothing queued is refused with why ("not in a workspace", "no fix queued"), never a
   button. 2026-12-10, the developer: "make sure the pull requests is integrated to follow-up where it can"; the page
   offered only Open workspace, so a queued fix meant leaving the page for Home or the panel. Guarded by
   `tests/pr-send-fix.test.ts`.
