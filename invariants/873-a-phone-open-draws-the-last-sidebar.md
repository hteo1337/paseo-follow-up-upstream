873. **A phone open draws the last sidebar** (`a-phone-open-draws-the-last-sidebar`). What each store kept
   (invariant 213) outlives the app, not just the tab, so opening Paseo on a phone or in a new browser tab draws the
   last sidebar (the tracked list, Needs you, Home's values, Paseo's rows) at once and the feeds then replace it. Web
   and desktop keep the records in localStorage, read on the first frame. The phone app has no web storage: they live
   in the device settings document `follow-up-last-known` (Paseo's native storage), which the first mounted surface
   loads (`client/last-known-device.ts`); a store recalled before it loaded draws it then, unless its own data came
   first, and no keep saves over the document before it was read. The app going to the background keeps the records
   (a phone app is closed from there), never a feed push. Keys carry their version (`follow-up:last-known:v2:`; 2.9's
   sessionStorage keys are removed on start), a store keeps at most `LAST_KNOWN_MAX_CHARS` and all of them
   `LAST_KNOWN_MAX_TOTAL_CHARS` (one native storage entry on the phone), records older than three days are not
   drawn, and once a host keeps something every other host's records are removed. The sidebar view also keeps the rows
   it drew (`shared/kept-sidebar.ts`, a few hundred bytes a row; the tracked list behind them is over the cap at
   scale): tagged with the plugin version and validated at read time, so another version's or a damaged record is
   dropped silently; drawn until the tracked list, Needs you and Paseo's listing have each answered (at most
   `KEPT_SIDEBAR_MAX_WAIT_MS`), then the live model in one swap; a kept row opens its workspace on a tap, while its
   menu, chips and question peeks wait for the live model. Per host is per developer (a Paseo host is a single-user
   daemon), so a host change is the clear. 2026-12-15, the developer: "On my
   Android phone, it took a long time ... to see the workspaces in the sidebar", "I want the sidebar to load
   instantly". Guarded by `tests/last-known.test.ts` (a new tab draws the last sidebar, which fails on the
   sessionStorage records; a phone open draws from the device document once it loads and a fresh answer wins over a
   late record; versioned keys, the cap and host change) and `tests/kept-sidebar.test.ts` (the kept rows read back
   unchanged and in order with the ids a tap needs, another version and damaged records are dropped, the swap waits
   for every store's own answer, the sidebar record survives a new tab).
