157. **Daemon addresses have one resolver** (`daemon-url`). The worker and standalone bridge both use
   `server/daemon-url.mjs` (`daemonUrl`, inlined into the generated bridge), built on the kit's `daemon-endpoint`
   module vendored in `server/daemon-endpoint/` (never edited here; CI's `vendor --check` compares it with the kit tag its
   headers name, `vendored-kit-matches-its-tag`). Match Paseo's main listener rule:
   split and trim TCP lists, preserve commas in socket and pipe paths, and let `PASEO_DAEMON_URL` win.
   No other production module reads `daemon.listen` directly. `tests/daemon-url.test.ts` checks both callers,
   address forms and the single-reader rule. Turning on Tailscale must never break Follow-up's connection.
