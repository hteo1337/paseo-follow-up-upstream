135. **One workspace view** (`one-workspace-view`). Home's detail pane, the right side panel (`follow-up`) and the
   main-area tab (`follow-up-view`) draw one `WorkspaceView` (`client/panel.tsx`), its layout from its own width only
   (`layoutFor`, `shared/workspace-layout.ts`: one dense column under 560, one roomy under 760, two under 1400, then
   three), never from where it is mounted. In more than one column the left (wide) column holds Needs you on
   top and the agent card under it, whatever waits (invariant 415). Only the head's controls and the reply box differ by place: the side panel
   never draws the reply box and its Chat section starts folded (the developer's fold wins, invariant 132). The agent
   card has one header line, the selected agent's row with Chat's controls (? hint, caption and fold, Open chat) at its
   right end (2026-11-30, the developer: "the 2 headers can be merged into one header"), and puts the Chat section (the
   peek's `TurnView` rows) and the reply box together, reading the saved transcript for an
   unloaded agent (invariant 1). Amber is Needs you's alone; permissions sit in it. Opening a workspace from the
   sidebar list or Home's Open follows `open_workspace_on` (`view` by default; Cmd/Ctrl opens the other), every surface
   through one plan, `rowOpenSteps` (`shared/display.ts`, run by `runOpenSteps`, `client/open-steps.ts`): the view opens as
   the tab alone; the chat (and Home's Enter) opens with the view docked in the side panel beside it (`dockSide`, `follow-up`
   at `explorer`), never the tab (2026-11-29, the developer: either the view by itself, or the agent's tab and the side
   panel; 2.6.0-beta.11's Home opened the tab beside the chat, the sidebar list docked nothing). Every other Open chat
   runs the chat plan too (`openRowChat`): the view's More menu (Home's pane, the side panel, the tab) and the tab's
   Open chat (2.6.0-beta.12 live: the More menu's Open chat called `openAgent` alone, so Home's pane menu never docked,
   while the harness clicked only Open). Never two copies on screen: while the workspace's tab shows, the side panel
   draws the view's column and drives the tab (invariant 278). The larger
   view (`LARGE_SCREEN`) is retired: its id only redirects to the tab. 2026-11-27, the developer: one view instead of
   the panel, the larger view and Home's pane each laying out the same workspace differently. Guarded by
   `tests/workspace-view.test.ts`, `tests/side-panel-one-line.test.ts` and `scripts/screenshots.mjs --only workspace-view,side-panel`.
