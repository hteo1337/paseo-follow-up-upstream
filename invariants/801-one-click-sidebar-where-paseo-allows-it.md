801. **One click makes Follow-up the sidebar where Paseo allows it** (`one-click-sidebar-where-paseo-allows-it`). On
   Paseo 0.21+ (`client.sidebarView`, read through `sidebarViewController`, `client/inbox.tsx`) whether Follow-up's view
   is the sidebar is Paseo's own answer (`isActive` + `subscribe`), even while the phone's drawer is closed, OR'd with
   the view's mount count, which is all an older Paseo has. Setup's and Settings' sidebar group offers Use Follow-up's
   view there (`sidebarSetupWay`: `select`, a plain message naming the place if Paseo refuses); an older Paseo keeps the
   place and its picture. Agents: `use_sidebar_view` (planned, audited) writes Display `sidebar_view_request`, with `view`
   `follow-up` (the default) or `default`, which puts Paseo's own sidebar back (`selectDefault`, else `select("default")`;
   2026-12-16, the Paseo 0.21 review item 5: "put my sidebar back" works from an agent), set_display
   refuses that key, and each open client with a controller switches once per request while it is under
   `SIDEBAR_REQUEST_FRESH_MS` old (`sidebarRequestDue`; a key per applied request, invariant 314, since each host's copy applies its own host's requests; a `default` request's key adds `|default`, so two hosts' requests stamped the same millisecond for different views both switch). A request counts as applied only once the switch worked: a refused one is tried again on its next delivery while fresh, with one call in flight at a time. So a device opened later or a
   client restarting on a recalled document never switches on an old ask. Every `client.sidebarView` call is guarded
   (no controller: nothing adopted, requests ignored). 2026-12-15, Paseo 0.21 review item 1. Guarded by
   `tests/sidebar-setup.test.ts` (both hosts), `tests/sidebar-view-controller.test.ts` and `tests/agent-parity.test.ts`.
