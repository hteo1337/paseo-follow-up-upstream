389. **A source's error says its source once** (`a-source-error-says-its-source-once`). Every failure the day's message
   collects (GitHub's review read, the chat read, the asks pick) goes through `sourceErrorLine`: the source named once,
   the first line only, an HTTP status in plain words ("GitHub didn't answer (HTTP 504)"). Never a hand-built
   "Label: raw" line. 2026-12-10, live QA of 2.8.0-beta.0: the warning line read "<source>: <source> HTTP 5xx".
   Guarded by `tests/assistant-page-polish.test.ts`.
