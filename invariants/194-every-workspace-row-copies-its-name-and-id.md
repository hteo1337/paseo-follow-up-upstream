194. **Every workspace row copies its name and id** (`every-workspace-row-copies-its-name-and-id`). The shared row menu
   (`rowMenu`, `shared/row-menu.ts`) lists Copy workspace name and Copy workspace ID on every row with a workspace,
   tracked or not, before Copy branch name, so Home, search results, the sidebar view (right-click, long-press,
   Shift+F10) and the workspace view's ⋯ all have them; each copies and says so in a toast. Paseo's own sidebar menu
   takes no plugin items (checked against `@getpaseo/plugin` 0.18.2), so Follow-up's menu is where they live.
   2026-12-01, the developer: "Copy workspace name (or id if that's a thing), in the context menu of right clicking on
   the workspace". Guarded by `tests/row-menu.test.ts`.
