69. **PR statistics hold no text** (`stats-records-hold-no-text`). A stats record (`statsRecordSchema`,
   `shared/pr-stats-records.ts`) holds numbers, times, logins, branch names and a title capped at `TITLE_MAX`; the
   queries never ask for a body, a comment's text, a diff or a file list, and the schema is strict, so nothing else
   can be stored. Records stay on the host. Guarded by `tests/pr-stats-privacy.test.ts`.
