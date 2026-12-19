340. **Setup changes config only after a confirm** (`setup-changes-config-only-after-confirm`). Setup by conversation
   changes the developer's agent config (`claude mcp add`) only on their Apply on the connect card, which shows the
   exact command and its scope, or on an agent's confirmed `source_connect` plan (a stdio command also waits for their
   Approve, invariant 310). A scan lists and a test reads, nothing else; the command is an argument array, never a
   shell, and the plan refuses a name Claude Code already lists, a non-https address (http only for localhost), a name
   outside `[A-Za-z0-9._-]` and a command starting with `-` (`connectCommand`, `shared/source-setup.ts`). Turning a
   source on stays the developer's switch or a confirmed `set_compass`. 2026-12-09, the Overseer day design: setup by
   conversation lets the Overseer connect tools, so nothing it proposes may run by itself. Guarded by
   `tests/source-setup.test.ts` and `tests/source-setup-service.test.ts` (a plan runs nothing; Apply runs the exact argv
   once).
