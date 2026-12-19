908. **A list payload is trusted only with this build's fingerprint** (`list-trust-needs-shape-and-fingerprint`): the
   workspace list reaches the client as follow.list's reply, the workspaces feed's events and the kept list from the
   last client. One of them skips the full zod parse only when it passes the shape check (`listReplyShape`,
   `keptListShape` in `shared/list-trust.ts`) AND its `fingerprint` equals `LIST_FINGERPRINT`, a hash of the list
   schemas' definitions computed at build time (`scripts/list-fingerprint.ts`, written to `shared/list-fingerprint.ts`;
   never the version string, so two builds of one version with different schemas never trust each other, and another
   host's worker or an older kept record is parsed in full). Anything else gets the full parse, as before. Tests and dev
   builds (anything but the packed client, which `scripts/build-client.mjs` builds with `FOLLOW_UP_SHADOW_PARSE=false`)
   run the full parse beside every trusted payload and throw on any difference. A trusted payload equals its full parse
   by construction: the worker builds each entry with `listEntry` from the store's workspaces, which are
   `workspaceSchema`'s output (load, commit, save in `server/store.ts`), so no node behind the fingerprint may rewrite a
   value (transform, pipe, catch, prefault), and a default or overwrite check is allowed only where the store's parse
   applies it, or where `listEntry` fills it (named in the test's LIST_ONLY). 2026-12-16: the first parse of the list
   (schema build and, on Hermes, zod compiling its validators) cost ~150 ms on web at 4x CPU even for a small list, and
   about 0.6-1.8 s on a phone, before the first row could draw, on cold and returning opens. The ask: trust the
   plugin's own server reply, gated on a build-time schema fingerprint, with a shadow full parse in tests and dev builds.
   Guarded by `tests/list-trust.test.ts` (the committed fingerprint is current; any schema change changes it; the
   worker stamps every answer; trusted equals the full parse on invented lists; another fingerprint, none, a bad shape
   or an older kept record gets the full parse; the shadow parse throws on a difference; the packed build alone turns
   it off; nothing behind the fingerprint changes data the worker didn't already change) and every client-store test, which runs the feed and the kept list through the trust path with the shadow
   parse on.
