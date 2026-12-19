388. **A panel line reads as its row** (`a-panel-line-reads-as-its-row`). A main task's or What's moving's meta in the
   Assistant panel is its Home row's line, clamped as the row clamps it (`META_LINES`, `shared/daily-message.ts`: one
   line on a desktop, two on a phone); the whole line is the row's accessibility label. 2026-12-10, live QA of
   2.8.0-beta.0: one main task's meta was a three-line paragraph about its workspace's agent, where Home's row shows one
   line. Guarded by `tests/assistant-page-polish.test.ts`.
