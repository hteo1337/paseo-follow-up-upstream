505. **Dispatch starts on the chosen host** (`dispatch-starts-on-the-chosen-host`). With Follow-up on two hosts or more,
   Dispatch's preview starts with a Host row (above Project): every host Paseo lists, the ones that can't take work
   (offline, no Follow-up) muted with their reason and never the default (`dispatchHostOptions`, `defaultDispatchHost`:
   the host asked for, then where the developer started work last, then most of their tracked workspaces, then this
   host; `shared/dispatch-host.ts`). Every per-host read and the dispatch go through the chosen host's own copy, so the
   project, base, agent choices, record, toast and Undo are that host's (`via` in `client/new.tsx`); My issues stay one
   list from the Assistant's host. A project only another host has is offered "on laptop" and moves the host with it;
   a host change keeps the developer's words and carries the project by name. Agents: `dispatch` and `start_workspace`
   take `host`; another host's is planned without a preview and, confirmed, queued in the fleet outbox, which the app
   starts through that host's own `follow.dispatch` (`runCourier`; workers never reach each other); images never queue,
   an unknown host is refused. With one host nothing changes. 2026-12-14, the developer: "I want an option to choose
   host in the dispatch screen (when multiple hosts)"; Q287 = A. Guarded by `tests/dispatch-starts-on-the-chosen-host.test.ts`
   and `scripts/check-multi-host.mjs --dispatch`.
