321. **Sources need no proxy** (`sources-need-no-proxy`). Every outside read works without mcpproxy: `SourceDirectory`
   (server/source-tools.ts) has two hosts behind its one seam. mcpproxy, when it is on PATH, wins and works as before;
   installed but down is still its error, so nothing is read twice. Without it (ENOENT) the **agent reader**
   (server/source-hosts.ts) serves the same discovery, health and reads from the developer's own agent CLI: the servers
   `claude mcp list` (the claude.ai connectors included) and `codex mcp list --json` print, with their health in the
   CLI's words; what tools a server has from one guarded fast-model turn per new server (`source-list`: ToolSearch loads
   them by exact name, and only names ToolSearch itself returned in the event stream are kept, write shapes dropped;
   kept in `source-tools.json`); and each read as one guarded turn (`source-read`) whose result is the stream's
   `tool_use_result`, the whole result, never the model's words, and only for the planned call with its exact
   arguments. Both turns run on the AI-jobs runner (`outside`, the hourly ceiling, the usage record), always Claude (the
   servers are Claude Code's) on the Summaries role's model when it is Claude, else Haiku, with `--setting-sources ""`
   (no hooks, settings, skills or CLAUDE.md; the connectors still load), user-scoped servers passed by `--mcp-config`,
   and the job guard granting exactly ToolSearch and the planned tool; the temp folder and the tool results Claude Code
   keeps on disk for it are removed after each turn. They never create or wake a Paseo agent. A Codex-only server is
   listed but not read ("Reads need Claude Code or mcpproxy."): Codex binds a per-run tool allowlist
   (`-c mcp_servers.<name>.enabled_tools`, verified 2026-12-08) but has no per-call guard yet. A background read of the
   same call reuses its result for `READ_REUSE_MS` (3 h), so the ranker's hourly run costs no new turns; a Retry reads
   again. No string the developer sees says mcpproxy (a row shows only the server it reads), nor Compass or Morning brief (`tests/no-concept-names.test.ts`).
   **An MCP endpoint is tried first** (`an-mcp-endpoint-is-tried-first`): when the developer sets one (`sources.endpoint`:
   URL, key file path, header; server/http-mcp.ts), every discovery asks it first, in the worker over Streamable HTTP
   (no process per read), seeing servers by each tool's `_meta` (`paseo-mcp-proxy/server`, `paseo-mcp-proxy/tool`) when given, else through both
   aggregating namings (`<server>__<tool>`, and `<server>_<tool>`
   with a hashed suffix for a normalized id: `listedReadTools`, `singleSplit`), with the same rules: read-only tools only (`readOnlyHint: false` and write shapes dropped),
   arguments shaped to the schema. Its key lives only in a 0600 regular file, opened once without following a link and
   checked and read through that one open file, kept in memory, never in settings, logs, errors (an echo is replaced before any text is cut)
   or views; it goes only to the checked URL (a redirect is an error, never followed) and only on a session opened for
   that same setting (a request waiting on another's opening keeps its own deadline). A listing has one deadline and fails past its page bound; a reply is bounded in bytes while it
   streams; grouping is linear in the tool count. When it fails, the usual order serves and source health says why in
   plain words (`hosts.endpointError`); a read the endpoint fails rediscovers and reads once more on the host chosen
   now, resolved and shaped against its listing. Source health names the serving host and counts reads per host
   (`hostStats`). Unset: the order above, unchanged. Guarded by `tests/http-mcp.test.ts` and
   `tests/http-mcp-hardening.test.ts` (loopback Streamable HTTP fixtures).
   2026-12-08, the developer: a teammate never set up the brief, and when he looked "it said he needs mcpproxy. Why
   does he need the MCP proxy? I want the morning brief to work for everyone." Guarded by `tests/source-hosts.test.ts`
   (a fake `claude` writing Claude Code's stream) and `tests/brief-sources.test.ts`.
