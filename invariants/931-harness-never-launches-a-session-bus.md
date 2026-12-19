931. **A harness never launches a session bus** (`harness-never-launches-a-session-bus`).
   Every harness process (`harnessEnv`: check scripts, screenshots, scale) runs with `DBUS_SESSION_BUS_ADDRESS`
   set to `disabled:` (`NO_SESSION_BUS` in `scripts/harness-env.mjs`), whatever the caller had: none, `autolaunch:`
   or the developer's real bus. A D-Bus client can't connect to that address or autolaunch from it, so a keyring
   lookup fails at once instead of running `dbus-launch`, and a harness never reaches the developer's own bus or
   keyring. 2026-12-16: on a headless host with no session bus, gh's keyring lookup inside renders ran plain
   `dbus-launch` on every run; each left an orphaned dbus-daemon and gnome-keyring-daemon holding inotify instances
   until the user's 128 were gone and fs.watch failed with EMFILE for every process of that user. Guarded by
   `tests/harness-env.test.ts` (`harness-never-launches-a-session-bus`).
