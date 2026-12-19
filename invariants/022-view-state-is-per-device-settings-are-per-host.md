22. **View state is per device; settings are per host** (`view-state-is-per-device-settings-are-per-host`). The
   settings category, settings folds, Home group folds and What's new "seen" live in the device settings document
   `follow-up-view` on Paseo 0.16 (`client/view-store.ts`), with localStorage kept as the first-paint cache for one
   release; on 0.15 they stay in localStorage. Anything an agent can set stays host-scoped, so the worker and its
   tools reach it: `home_sort`, `sidebar_sort` and `home_view` are Display fields, never device-scoped. Reads paint the cache first and the document
   when it loads, never the default in between; a write made while the document loads is replayed into it when it
   arrives (`writes-while-loading-reach-the-document`), so a tab opened at start-up isn't forgotten. Needs you opens on
   every mount. Guarded by
   `tests/view-settings.test.ts` (including the `home_sort` host-scope scan)
   ([docs/settings.md](docs/settings.md)).
