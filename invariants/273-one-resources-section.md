273. **One resources section** (`one-resources-section`). Spec and Links are one section, Resources: what was pinned
   (a spec an agent or the developer set, first; then what an agent pinned with `link_item` or the developer pinned or
   added, in the order they came), a compact row each with its kind's icon, as many as there are (the tab folds past 5,
   capRows). What Follow-up only found (links seen in the work, published artifacts, a detected spec) is one
   "N more found" row under it, never counted as a resource; a detected spec is a row only while nothing is pinned
   (`resourceRows`). Pin and Unpin are on the row itself (a pin on hover on a desktop; a long-press sheet with Pin or
   Unpin and Open on a phone, drawn only then, so the index costs nothing more at rest), on a resource's page and on
   the found list, all through the same paths an agent takes
   (`usePinResource`: Pin is Add, the server's `LinkedItems.link` that `link_item` runs; Unpin is Remove, which
   `unlink_item` runs, or the spec link's remove, `set_workspace_spec`). The agent text says what to pin: the spec, a
   doc or site the work follows, an artifact published for the developer, the issue or thread it starts from, never
   what it only mentions (`linkInstruction`, `link_item`). 2026-12-05, the developer: "a spec may be a site, a file, a
   doc or an artifact the agent decided matters ... auto-detected links mean little". With the machinery folded it costs
   less (`tests/support/view-r-cost.ts`, 2026-12-05: tab 1440 open 172 texts · 245 views · 5 reads against
   199 · 255 · 5; side panel 440 56 · 86 · 5 against 58 · 86 · 5; the row pin added nothing: tab 172 · 286 · 5 and
   panel 56 · 88 · 5 before and after). Guarded by `tests/view-r.test.ts`, `tests/view-r-tab.test.ts` (the row's
   Unpin on hover and in the phone's sheet), `tests/view-r-panel.test.ts` and `INVARIANTS`.
