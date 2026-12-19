82. **Nothing built in about a workplace** (`nothing-built-in-about-a-workplace`). No MCP server name, person,
   channel or id is written in code: a source is found by its tools (shared/brief-sources.ts `RECIPES`: tool-name
   shapes and input schemas), the developer's chat id is read from the chat tool's own description, and people,
   channels and the plan are picked at run time. A server renamed in mcpproxy or Claude Code is found the same way.
   2026-11-22: the ranker, the Summary, Linked, New and the plan's finder each named one host's chat and Linear servers.
   Guarded by `tests/brief-sources.test.ts` (it scans server/, shared/ and the worker for qualified tool names and
   for any `mcpproxy` run outside the source directory).
