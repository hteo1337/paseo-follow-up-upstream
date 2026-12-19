263. **A report runs in its own workspace and leaves none behind** (`a-report-runs-in-its-own-workspace`). Report an
   issue's Send always opens a workspace for the report (a directory workspace in the project it was opened from,
   followed at once) with one agent that does the work; there is no Send to, and the workspace it was opened from is
   only the report's subject (invariant 154). The developer isn't in that chat, so the agent asks everything through
   the question card (`report_issue`'s report session: the procedure says so, and the dry run hands over the exact
   File it / Change it / Don't file it question), files only after File it, and every way out (filed, a prefilled link
   without sign-in, cancelled, failed, the question dismissed: Don't file it, recorded and archived by the worker past
   Undo's window since the agent never hears of it) is recorded once, shown as one toast with the link, and archives the workspace
   when the agent's turn ends (a worker stop in between: at the next turn end or start). A start that fails archives
   what it made. The sheet keeps one height whatever it holds, with no list inside. 2026-12-05, the developer: the
   sheet grew and shrank, its dropdown popped out past its edge, and "nobody needs to pick an existing agent for a
   report". Guarded by `tests/report-send.test.ts`, `tests/report-session.test.ts`, `tests/report-from-panel.test.ts`
   and `tests/archive-on-click.test.ts`.
