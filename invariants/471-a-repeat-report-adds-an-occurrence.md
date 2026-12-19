471. **The same bug is one task** (`a-repeat-report-adds-an-occurrence`). A report delivered to a workspace whose open
   task already holds the same bug (the kit's fingerprint: the same kind and title, case and spacing aside) adds an
   occurrence to that task: its file gets the new record and its note the count, and its revision stays, so its agent
   gets no second message. A done or waived task's bug reported again is a new task. Guarded by
   `tests/report-to-workspace.test.ts`.
