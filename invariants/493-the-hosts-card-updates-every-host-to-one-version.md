493. **The Hosts card updates every host to one version** (`the-hosts-card-updates-every-host-to-one-version`). With
   Follow-up on two hosts or more, Settings → General starts with one Hosts card (it takes over the top line of
   invariant 453/481 there and holds the Assistant's host, invariant 478): one row per host Paseo knows, in Paseo's
   order, its Follow-up version and its own updater's state read from its own copy (`follow.updates`, never asking
   npm), or No Follow-up here, or an offline host's version when last seen (`hostRow`, `shared/hosts-card.ts`). Each
   host updates itself (its quiet moment, watchdog and rollback); the card's Update and Update all ask each host's own
   copy (`follow.install-update`) for one version, the newest any host runs or has been offered, never a downgrade
   (`targetVersion`), skipping hosts offline, installing or that can't update themselves; nothing is queued for an
   offline host. The card hands every copy what it saw when it changed (`follow.hosts-seen`, `hosts-seen.json`), so
   `updates_status` has `hosts`, and `install_update { host }` installs here only and refuses another host with how it
   gets the update (U8: workers never reach each other). With one host nothing changes. 2026-12-14, the developer:
   "a custom panel in the settings when there are multiple hosts, showing which one we are on, what version of
   follow-up each of them has if installed at all (with option to update in them?)"; Q287 = A. Guarded by
   `tests/the-hosts-card.test.ts` and `scripts/check-multi-host.mjs --hosts-card`.
