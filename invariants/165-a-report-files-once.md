165. **A report files once** (`a-report-files-once`). One report is one issue (or one comment), whatever fails on the
   way. Before `report_issue` posts, and in every dry run, it checks for the same report filed in the last 24 h: the
   worker's own record of what it filed, then the reporter's own issues by title or comments by the report's hidden
   marker (`<!-- report:<fingerprint> -->`, from kind, title, fields and target), read from GitHub's REST list
   (`creator=`, `since=`), never search, which lists a new issue late (`ownRecentIssues`, `ownRecentComments`,
   `server/report-issue/github.ts`). A repeat gets the existing link (and `comment_on` for new details), never a second
   post. "Nothing was filed" is said only when known: GitHub answered with a refusal (`ReportRefusedError`), or its
   list reads back nothing. A failure with no answer (a timeout, a 5xx) looks first; when that can't be read either,
   the reply says it isn't known and the same report won't post again until GitHub can be read. Found by an outside
   report filed twice 38 s apart (#397, #398). Guarded by `tests/report-issue.test.ts`.
