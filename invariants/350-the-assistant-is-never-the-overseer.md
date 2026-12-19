350. **The Assistant is never the Overseer** (`the-assistant-is-never-the-overseer`). In 2.8.0 the Overseer was renamed
   the Assistant: every string a person or an agent reads (UI labels, the Home and sidebar row, the panel, Settings,
   accessibility labels, toasts, tool descriptions, the Assistant's own prompt, README and docs/) says Assistant, and
   "agent" stays the word for the workers, so the Assistant never reads as just any agent. Internals keep the old
   word so nothing breaks for an existing install or an agent's prompt: tool names (`follow_overseer_*`,
   `overseer_*`), RPC names (`follow.overseer-*`), settings keys (`enable_overseer`, the `overseer` role and feature
   ids), stored ids and kinds (`overseer-forward`, `ask:overseer`), file and module names, and data paths
   (`overseer.json`, `overseer-digest.json`, `overseer-home`). Old forwards in chats keep being read
   ("From the developer via Overseer:", `FORWARD_PREFIXES`), search still finds the row by its old name
   (`overseerMatches`). Paseo's workspace and agent are titled Assistant (`assistantTitle`, `nameWorkspace`,
   `server/overseer.ts`: once per worker, on start and the 10-minute check, through set_workspace_title and
   update_agent): a workspace with no title (Paseo showed its folder, `overseer-home`) or one titled
   `LEGACY_OVERSEER_TITLE`, and an agent titled that; a name the developer gave either stays, and the folder (a data
   path) keeps its name. Paseo's header shows the workspace's project beside its title, and a project with no label
   shows its folder: 2026-12-18 it read "Assistant  overseer-home". So the same check labels the project rooted at the
   Assistant's folder "Assistant" (`assistantProjectName`, through Paseo's project rename, `renameProject`: a label
   only, the folder, the agent's cwd and its history never move; Paseo hides a project name equal to the title, so
   the header reads "Assistant"). Only that folder's project, only with no label or the old one; a label the developer
   gave stays, and a Paseo without the rename leaves it. Every name the Assistant hands Paseo (workspace title, agent
   title, project label) is user-visible and never carries "overseer" in any case. Guarded by `tests/overseer.test.ts` ("Paseo's header never shows the folder") and `tests/no-overseer-in-ui.test.ts` (every string, JSX text and regex in
   `client/`, `shared/`, `server/`, `scripts/` and the entry files, and the prose of docs/, changes/, skills/, README,
   OVERVIEW and PRODUCT; each exemption with its reason).
