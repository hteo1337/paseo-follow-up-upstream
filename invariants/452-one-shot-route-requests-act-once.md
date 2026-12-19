452. **A one-shot route request acts once** (`one-shot-route-requests-act-once`). A request carried in a screen's route
   (`new` opens Dispatch, `ask` focuses the Assistant's reply box, `next` relays "& next", `setup` reopens setup) acts
   on the mount that first sees it and never again on that page: Home takes it through `useOneShot`/`takeOneShot`
   (`client/one-shot.ts`) and every producer mints it with `newOneShot` (a time and a random part,
   `shared/one-shot.ts`). Taken tokens are the page's (`globalThis`, mirrored in sessionStorage), not a module's: each
   host's copy of Follow-up is its own module, and Paseo's host picker moves a route, params and all, to the other
   host's copy. A token older than `ONE_SHOT_MS` never acts (a reload restoring an old route). A request no screen shows
   within `NEVER_SHOWN_MS` is dropped (`requestExpired`, `client/host-slot.tsx`), so it never opens on whatever later
   mounts that copy's Home. The class: an action read from route state on every mount, while Paseo mounts screens again
   on its own (host picker, a host reconnecting, a plugin reload or update). 2026-12-14, a developer with two hosts
   running Follow-up: clicking the Assistant opened Dispatch. Guarded by `tests/one-shot-route-requests.test.ts` (two
   module copies, remounts, the expiry, and a scan of every producer and reader) and
   `scripts/check-multi-host.mjs --repro dispatch`.
