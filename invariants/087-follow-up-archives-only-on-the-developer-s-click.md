87. **Follow-up archives only on the developer's click** (`follow-up-archives-only-on-the-developer-s-click`). The row
   menu's Archive workspace… (any row with a workspace; first in triage on a row ready to archive, else last in tidy)
   sends Paseo's own archive request (`workspaces.archive`, the one Paseo's sidebar and agents' `archive_workspace`
   send) and only from its confirm step, whose lines say what Paseo's archive does: agents stop, terminals close, a
   worktree Paseo owns is deleted, uncommitted changes in it are lost (named as possible while its git status is
   unread), unpushed commits stay on the branch, and Paseo can restore it (`archiveConfirm`). No timer, rule or
   tool archives merged or done work. The only other archive calls undo a workspace Follow-up itself just created
   (Report an issue's and New's rollback, New's Undo), and close a report workspace Follow-up opened for one report
   once that report is filed, cancelled or failed (`ReportWorkspaces`, `server/report-send.ts`: after its agent's turn
   ends, once, or when the developer dismissed its question; it has no other work in it, and Paseo can restore it). Guarded by `tests/archive-on-click.test.ts` (every archive call
   in the plugin is allowed by name) and `tests/row-menu.test.ts`.
