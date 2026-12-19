49. **Tool sign-in probes share all known credential locations** (`tool-sign-in-probes-share-known-locations`).
   Keep each tool's saved-token lookup in one function, checking every known location and falling back past missing,
   unreadable or invalid files. Graphite detection and API requests both use `graphiteAuthToken` in
   `server/graphite.ts`: config `graphite/user_config`, config `graphite/auth`, then `~/.graphite_user_config`.
   Config means `$XDG_CONFIG_HOME` or `~/.config`. Settings, Auto, onboarding and diagnostics consume the shared
   detection result. Never expose tokens or file contents in logs, errors, diagnostics or test output.
   Guarded by `tests/pr-workflow.test.ts` and `tests/graphite.test.ts`.
