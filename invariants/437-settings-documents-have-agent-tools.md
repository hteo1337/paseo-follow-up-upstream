437. **Settings documents have agent tools** (`settings-documents-have-agent-tools`). Every host settings document a
   client writes (`useSettings(X)` with `scope: "host"`) is in the parity map as `settings.<id>` with a read tool and a
   planned write tool: `display` (`display_settings`, `set_display`) and `questions` (`question_settings`,
   `set_question_mode`, 2.9). A renamed field keeps its old name working for a release: `set_display` takes 2.8's
   `showSidebar` and saves `enable_follow_up_sidebar_row` (the host moves a saved `showSidebar` once, on start,
   `followUpRowMigration`). View state (category, folds) is a device document and exempt. 2026-12-13, the setup audit:
   the question mode had a setup row and a Settings row but no agent tool. Guarded by `tests/agent-parity.test.ts`
   (`tests/support/client-rpcs.ts` finds every `useSettings`) and `tests/sidebar-rows.test.ts`.
