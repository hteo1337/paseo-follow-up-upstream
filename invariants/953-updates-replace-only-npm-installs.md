953. **Updates replace only an npm install** (`updates-replace-only-npm-installs`). Follow-up's updates (the six-hour
   schedule, Install automatically, Install now, the Hosts card's Update and Update all, the detached installer, its
   rollbacks and switch back, and 2.0's id move) only ever replace an install that came from npm: a plain npm
   install, or a plugin registry's npm pin. A local folder, a linked checkout, a dev build, a Git checkout (a
   registry entry backed by Git included) or a source Follow-up can't tell is never updated, removed, disabled or
   reinstalled over. Paseo's row is read again right before the installer starts (`launch`, `server/updater.ts`)
   and before every step that changes the install (`fromNpm`, `server/update-watchdog.mjs`), because the developer
   can swap the install at any time, even while a new version is on probation; finding one that isn't from npm, the
   installer ends with "… so the installer left it alone" and touches nothing. 2026-11-09, the developer: the update
   schedule must never overwrite a local install; it may only replace installs that came from npm. Guarded by
   `tests/local-install-never-replaced.test.ts`.
