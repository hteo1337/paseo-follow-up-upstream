363. **The merged list acts through the owner** (`fleet-sources-route-to-the-owner`). In the merged sidebar list every
   action on a row reaches the host that owns it: the merged stores route anything about one workspace or agent to the
   copy that lists it (sign-off, Later, dismiss, undo, the workspace view, the side panel), and every RPC a surface of
   the mounted copy makes with a `workspaceId` or `agentId` another copy owns (the row menu, the chips, a question's
   answer, a peek's read) goes through that copy's own client (`useRoutedRpc`, `ownerRpcFor`), and archive and pin
   through that host's Paseo API (`ownerPaseoFor`). Ids are random per host, so the owner is never ambiguous; with no
   merged list nothing is rerouted. **The newest copy draws the view** (version handoff): each copy registers its
   `version` and whole `View`, and the mounted view draws the newest registered copy's (`newestCopy`, semver precedence;
   missing or unparsable never wins, ties stay with the mounted copy), the next newest once its host leaves the page, and
   itself inside a boundary when that view throws (`SidebarHandoff`). Guarded by `tests/fleet-sidebar.test.ts` and
   `tests/sidebar-every-host.test.ts`.
