256. **Errors teach with an example** (`errors-teach-with-an-example`). An agent tool's invalid-argument error says what
   was wrong and ends with one valid call to copy (`Example: update_obligation {...}`; through `run_action`, a
   `run_action` call). One helper, `teach` (`server/mcp.mjs`), on every path: `checkArgs` wraps the schema check for the
   native tools, the bridge, the CLI and `run_action`, and the worker teaches its own argument rules the same way
   (needs_you's `validateNeedsYou`, every update_obligation refusal except one that names the tasks by id:
   `tasksListed`, `shared/task-dup.ts`). update_obligation by id needs no title, it keeps the stored one
   (`title-kept-by-id`), so the most common error is gone at its source. Examples are data: `TOOL_EXAMPLES`
   (`shared/agent-text.mjs`) for the tools agents get wrong most, else built from the tool's input schema; never a
   per-tool error string. 2026-12-05, the compaction report:
   after a compaction agents retried from memory (update_obligation without its title, needs_you `questions` with
   kind=action, an ask over 120 characters) and the errors pointed at a schema they couldn't see. Since 2026-12-16 the
   schema takes a needs_you ask up to 1000 characters: a kind=done ask over 120 is cut on the server (`cutAsk`), and any
   other kind gets the server's short taught refusal, never the schema dump (`tests/needs-you-ask-limit.test.ts`). Guarded by
   `tests/tool-errors.test.ts` (every tool's error carries an example that passes its own schema) and
   `tests/task-id.test.ts` (title-kept-by-id).
