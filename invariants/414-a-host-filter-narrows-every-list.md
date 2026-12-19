414. **A host filter narrows every list** (`a-host-filter-narrows-every-list`). With two hosts or more, Display has a
   Host filter beside Project and Labels (invariant 353), saved as `home_view.hosts` by each host's label in the app
   and written by `set_display` too (agent parity). `filterKeeps` stays the one test (invariant 354): it reads every
   row's `hostName`, which the merged sources set on each host's rows, the main host's included (`client/fleet.ts`), so
   Home, the sidebar view, the badges and Catch up follow it and "N need you elsewhere" counts the other hosts' asks.
   A surface that doesn't know the host (one host drawn, a host's own tools) isn't narrowed by it (unknown keeps,
   invariant 7); with one host there is no Host row. The Display menu holds its rows in three plain sections,
   `DISPLAY_SECTIONS` ("Which workspaces": Project, Host, Labels, Active, Background; "Arrange": Group by, Sort by;
   "Each row": Title, Details), with values that say what they do (All or the picks, Background Hidden or Shown,
   Details naming what is on, `detailsValue`). 2026-12-11, the developer, once every configured host was drawn: "do a
   host filter ... so I can see workspaces for a specific host", and the menu's flat list of seven rows wasn't clear.
   Guarded by `tests/host-filter.test.ts`.
