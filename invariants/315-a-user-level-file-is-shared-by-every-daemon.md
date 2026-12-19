315. **A user-level file is shared by every daemon of the user** (`a-user-level-file-is-shared-by-every-daemon`). Two
   Paseo daemons under one OS user (two `PASEO_HOME`s: a desktop-managed and a CLI daemon, a second test daemon) each run
   a Follow-up worker, and both write the same user-level files: Claude Code's `settings.json` and every Codex home's
   `hooks.json`. A worker adds and removes only its own entry there (the one that runs its own data dir's
   `agent-hook.mjs`, either spelling) and 1.x's, never another daemon's (`reconcileHooks`, `server/agent-hooks.ts`), so
   no start replaces another worker's hook and no stop removes it. Each hook therefore runs for every daemon's agents,
   so the worker stamps every launch with its data dir (`FOLLOW_UP_DATA_DIR`, `withTools` in `index.server.ts`) and a
   hook gives an agent stamped by another data dir nothing (`ownAgent`, `server/agent-hook.mjs`); an unstamped agent
   (opened before the update) is served as before. Any new user-level write follows the same rule. The other user-level
   writes are removals only (1.x's global MCP entries, `server/mcp-registrations.ts`), which every daemon agrees on.
   2026-12-08 (the multi-host audit): each start dropped every Follow-up hook and added its own, so the last worker to
   start won, the other daemon's agents ran a hook reading the wrong data dir (no workspace context, no turn-end nudge,
   the wrong brief), and either stop removed both. Guarded by `tests/hooks-per-daemon.test.ts`.
