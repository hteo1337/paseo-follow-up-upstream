191. **Daemon clients reach every listener** (`daemon-clients-reach-every-listener`). Every `DaemonClient` Follow-up
   builds (the worker's `openDaemon`, the standalone bridge, the update watchdog's install and move) opens its socket
   through `daemonSocketFactory` (`server/daemon-url.mjs`): the `ws` package resolved beside Paseo's own client, given
   the path for a socket or pipe, as Paseo's CLI connects. However Paseo listens (host:port, a bare port, IPv6, a
   listener list, a socket or pipe path) reaches the same delivery path; no client is left on DaemonClient's default,
   Node's built-in WebSocket, which refuses `ws+unix://` ("expected a ws: or wss: url"). A connection that fails logs
   its real cause once (`sharedDaemon`, "can't connect to Paseo at <address>: <reason>", the address without
   credentials or query), again only when the cause changes or after a connection opened, never a bare "Paseo
   unreachable"; the queue keeps its own `PASEO_UNREACHABLE` state. Report an issue's Versions rows say the same
   reason instead of a bare "unknown". 2026-11-30: with `daemon.listen` on a socket, Paseo's app and screens worked
   but the worker never connected, so every answer stayed queued as "Paseo unreachable", and diagnostics read both
   versions as unknown, with the cause dropped. Guarded by `tests/daemon-clients.test.ts` (a real WebSocket server on
   each listener form, reached by the real `DaemonClient` from the worker's options and from the generated bridge; a
   sweep of every `DaemonClient` the plugin builds) and `tests/daemon-url.test.ts`.
