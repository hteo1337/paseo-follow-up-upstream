214. **Harness pages run plugins** (`harness-pages-run-plugins`). Every browser a harness script opens comes from
   `scripts/harness-browser.mjs` (`launchBrowser`, `launchPersistentContext`), and every context it makes sets Paseo's
   own "Run plugins without asking" switch (`PLUGIN_BYPASS_KEY`) before the app's first script, so a page draws
   Follow-up, never Paseo's "Allow plugin in this app?" sheet. Older Paseo ignores the key. 2026-12-03, the Paseo
   0.19.0 check: 0.19.0 asks once per host before running a plugin's client code (#11717), and all 16 review shots and
   every locator timed out behind that sheet, which nobody in a harness presses. Guarded by
   `tests/harness-browser.test.ts` (the key and value Paseo reads, every context and page, and a scan for any script
   that launches Chromium itself) ([docs/testing.md](docs/testing.md#rules-for-harness-daemons)).
