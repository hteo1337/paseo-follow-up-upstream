11. **Reporting an issue costs no standing context and posts nothing without a yes**
   (`report-issue-costs-no-standing-context`, `report-issue-files-only-after-confirm`,
   `report-issue-never-carries-secrets`). `report_issue`'s description is one line of at most 150 chars; its procedure
   comes back from the first call, and nothing is added to hooks or instructions but one sentence (report plugin bugs
   with the plugin's report tool, never `gh issue create`; invariant 470). The dry run only reads; filing needs
   `confirm` with the plan id (and `screenshot_consent` when there are screenshots). Everything an issue carries goes
   through one Redactor. A report about one workspace files only its structure (invariant 154). The same report files once (invariant 165). A report session (invariant 263) files only after the developer's File it on the question card the dry run hands over. Guarded by `tests/report-issue.test.ts` and `tests/report-issue-redact.test.ts`
   ([docs/report-issue.md](docs/report-issue.md)).
