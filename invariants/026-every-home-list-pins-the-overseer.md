26. **Every list Home's list feeds pins the Overseer** (`every-home-list-pins-the-overseer`). Paseo's sidebar view is
   Home's list, so it shows Home's Overseer row whenever Home would, from the same state (`listOverseerRow` over
   `overseerRowState`, `shared/overseer.ts`), stacked like its other rows (`HomeList` `stackOverseer`). Selecting it
   opens the Overseer panel (invariant 338): on Home in its detail pane, from the sidebar view on Follow-up's screen,
   full width; the panel's Open full opens the Overseer's chat. A list
   filter keeps it only when the query is about it (`overseerMatches`), marks the match and draws it first above the
   results (`overseerInResults`). When the host has pins it
   is the first row of Pinned, above the pinned workspaces; without any it stays on top. Guarded by
   `tests/sidebar-overseer.test.ts` and `tests/home-arrange.test.ts`.
