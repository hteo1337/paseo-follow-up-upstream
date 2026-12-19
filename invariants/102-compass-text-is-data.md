102. **Compass text is data** (`compass-text-is-data`). Extraction runs with no tools: the job guard's empty grant on
   Claude, the read-only sandbox on Codex; with Summaries on any other provider Compass reads nothing at all, not even
   the conversation, and Settings and `compass` say why in one line. The prompt fences the messages as data. The text
   read is never written to disk or a log: `compass.json` keeps a note's quote (at most 280 characters) until 7 days
   after it ends, and a doc's hash and its blocks' hashes, never their text; `usage.jsonl` keeps no text. A local
   file's path stays in the source's settings: it is never a place key, a cursor, a log line or an error. Guarded by
   `tests/compass-read.test.ts` and `tests/compass-configs.test.ts`.
