352. **The header button opens what Settings says** (`header-button-opens-what-settings-say`). The Follow-up button in a
   workspace's header opens the target Display `header_button_opens` names, read at press time: `view` (the default;
   unset or unknown reads it, invariant 7) the workspace view's main-area tab, `side` the side panel beside the chat.
   A second press does what Paseo's own side panel button does: `side` hides the side panel while Follow-up is the tab
   in front there (another tab in front: Follow-up comes to the front instead), and `view` goes back to the tab that was
   in front before the first press (none, or closed since: the view's neighbour in its pane; alone there, the view
   stays). A press never does nothing while there is somewhere to go. Opening goes through the same calls as
   before; only the second press reads Paseo 0.19's workspace layout (`client.workspaceLayout`), and without it, or when
   it throws, every press opens (`pressHeader`, `shared/header-press.ts`). Follow-up's list as Paseo's sidebar view is
   not a choice: Paseo has no plugin call that switches the sidebar view. Agents read and set it through
   `display_settings`/`set_display`. 2026-12-07, a teammate of the developer's wanted the button to open Follow-up beside
   the chat. Guarded by `tests/header-button.test.ts` and `tests/agent-parity.test.ts`.
