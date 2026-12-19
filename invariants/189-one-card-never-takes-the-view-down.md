189. **One card never takes the view down** (`one-card-never-takes-the-view-down`). Every card and sheet the workspace
   view draws (the side panel, the tab, Home's pane: shipped, Needs you, pointed and shown cards, the agent card,
   messages, Your questions, the PR stack, tasks, Activity, the workspace card, and the PR, question and spec sheets)
   draws inside `CardBoundary` (`client/card-boundary.tsx`, through `guard` in `client/panel.tsx`): a JS error thrown
   while one renders turns that card into one line, "This card couldn't be shown · <the error>", and every other card
   keeps working; new data (the workspace's `updatedAt`) tries it again. Paseo's own boundary wraps the whole plugin
   surface, so without these one card's throw blanked the tab. Native crashes (invariant 51's Android roles) happen
   outside JS and stay that invariant's. 2026-11-30, the developer on 2.6.0-beta.12 in the Android app: one busy
   workspace's Follow-up tab showed only "Plugin failed: Cannot read property 'trim' of undefined" while web drew it;
   the trigger was gone by the time it was read (its data, its live replies and every sheet it could keep open rendered
   under the native stand-in and under Hermes, on main and beta.12). Guarded by `tests/phone-tab.test.ts` (a card whose
   data its renderer can't draw becomes one line and the PR card still draws; a permission choice with no label; the whole tab of a busy fictional
   workspace, every fold open, and every sheet it keeps open, under the native stand-in). Catch up too: each card (Skip under its line) and the whole screen (Back to Home), reported as section
   `catch-up` (invariant 299).
