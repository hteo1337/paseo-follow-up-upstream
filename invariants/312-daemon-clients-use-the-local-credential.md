312. **Daemon clients use the local credential** (`daemon-clients-use-the-local-credential`). Every `DaemonClient`
   Follow-up builds (the worker, the standalone bridge, the update watchdog's install and move via `jobClientOptions`)
   takes its auth from `daemonAuth` (`server/daemon-url.mjs`), in this order: an explicit password (`PASEO_PASSWORD`,
   `PASEO_PASSWORD_FILE`), then `$PASEO_HOME/local-credential`, then the legacy `~/paseo-hub/secrets/daemon-password`,
   so a stale legacy file never shadows a working token. The token is read at each connect and sent only while that
   home's `paseo.pid` says its daemon listens at the address being dialled (`localCredentialFor`), stricter than
   Paseo's `normalizeLoopbackToLocalhost` because another process can own the same port elsewhere. TCP matches only a
   numeric host in the same family: itself, or `0.0.0.0` for `127.0.0.1` and `::` for `::1` (no hostname, no
   cross-family); ports compare by value (ws's default is 80; `wss` never matches). A socket matches only the absolute
   path the lock records, taken literally, and only when the path `ws` dials (it re-parses the URL, the dialled `~`
   expanded to the user's home) is that path. A changed `daemon.listen`, a blank, relative or missing lock, a bare
   number (Paseo writes TCP as host:port, so that's a relative socket's name) or a `PASEO_DAEMON_URL` elsewhere gets
   no token. Paseo rewrites the token at every start and deletes it at stop, and
   each connect re-reads it, so the next connection picks up a rotated token; a token that is stale while Paseo runs
   (an old file restored) shadows the legacy file until the file changes or Paseo restarts. The watchdog's job carries
   the home and passwords (`auth`), never the token. Guarded by `tests/daemon-clients.test.ts` (the hello the worker,
   the generated bridge, the install and the move each send, on their own listener, across the listener and password
   cases; the sweep of every `DaemonClient` the plugin builds).
