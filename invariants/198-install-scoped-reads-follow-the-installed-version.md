198. **Reads kept for the session follow the installed version** (`install-scoped-reads-follow-the-installed-version`).
   Paseo re-evaluates a plugin's client on its catalog event, but an app that misses that event (its connection drops
   while the update runs) re-reads the catalog on reconnect and keeps a client whose bundle didn't change (an rc or
   beta becoming its stable), query cache and all. Every read the client keeps for the session (`staleTime: Infinity`:
   the release notes, onboarding) uses a key in `INSTALL_SCOPED_KEYS` (`client/install-scope.ts`) and refetches the
   moment the client hears a different installed version: from a reply in the cache (the updater's view, the release
   notes' own read) or from the worker itself, whose home feed carries `version` (`reportInstalledVersion`), and every
   subscribe, a reconnect's replay included, gets that value first. The updater's view is read again too, so Home's
   version line moves with it. No app reload; What's new closes per version, so the new version's notes open. 2026-12-01,
   the developer after 2.6.0-beta.14 to 2.6.0 under an open app (the relay connection dropped as 2.6.0 started): What's
   new from Settings showed 2.5.1 on top, no 2.6.0 and no Installed tag, and didn't open by itself until a reload.
   Guarded by `tests/install-scoped-reads.test.ts` (a scan for any other read kept for the session) and
   `scripts/screenshots.mjs --only notes-after-update` (an update under an open web client whose connection drops
   meanwhile; writes `notes-after-update.json`).
