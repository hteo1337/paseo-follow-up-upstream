278. **The side panel drives the tab** (`the-side-panel-drives-the-tab`). While a workspace's Follow-up tab is on screen
   on desktop, Paseo's right sidebar `follow-up` panel draws the new view's own column (`ViewR` with `column`,
   `client/view-r.tsx`: the same `IndexList` the wide tab draws on its right, Needs you, Resources, Cards, Agents, PRs,
   Tasks), never a second reader. A press there opens the row in the tab's reader (`tabLink.pick`, `client/tab-showing.ts`;
   the tab takes it), the row the tab's reader shows is highlighted in the panel (`tabLink.publish`), and Back stays in
   the tab. While the panel's column reports itself on screen (`useColumnShowing`), the tab hands its index over at any
   width and draws only its reader across its whole width: wide or narrow, it opens Needs you's first item, or the last
   one opened (`full`). The sidebar closing or switching to Files or Changes brings the tab's own index back at once:
   a wide tab's column, a narrow tab's index, whose Back returns to it from the reader. Unknown keeps the index.
   Neither side has a visibility signal from Paseo, so each reports its own root on web (`watchShown`,
   `shared/tab-showing.ts`: IntersectionObserver plus `offsetParent`, since a hidden tab or panel is `display: none`); no
   upstream API is needed. The tab lists what the panel lists while handed over (`useIndexRows` with wide), so a pick
   names the same row; the column answers no keys (the tab beside it does). Phones, Home and a panel without the tab
   open are unchanged. Only the previous view (the default; Display `enable_workspace_view_beta` off) has no column, so beside its tab the
   panel still draws one line, its title and "Showing in the tab" (`ShowingInTab`); it goes when the new view stops being a beta.
   2026-12-06, the developer: "Showing in the tab" wasted the sidebar (reported at narrow width); the panel should show
   the view's column and drive the tab. This replaces invariant 135's one-line rule (Q198). Guarded by
   `tests/panel-drives-tab.test.ts`, `tests/side-panel-one-line.test.ts` and
   `scripts/screenshots.mjs --only view-r --shot ^pd-`.
