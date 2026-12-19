387. **A panel row tap shows its row** (`a-panel-row-tap-shows-its-row`). Every row of the Assistant panel that names a
   Home row (Your main tasks, Since yesterday, What's moving, an action item's workspace button) hands its key to
   `onRow`, and `onRow` always shows that row somewhere on screen (`panelRowOpener`, `client/panel-row.ts`): in Home's
   detail pane beside the list, on a phone the row's own screen, and on the full-width Assistant page (`view=overseer`,
   which draws the panel alone) Home with the row selected (`openItem` with `at`). Never a bare select on a page with no
   detail pane. A key finds its row even after the row changed form (`resolveRow`: the day's message keeps the
   `ws:<id>` it was built with while the row became `agent:<id>`), never the Assistant panel in its place. 2026-12-10,
   live QA of 2.8.0-beta.0: on that page every such row did nothing on a desktop; the fix's render then opened Home with
   the panel still drawn, for a stale key. Guarded by `tests/panel-row-shows-its-row.test.ts`.
