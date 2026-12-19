42. **Home announces every newer stable in Tell me mode** (`update-notice-every-stable`). Major, minor and patch
   releases count, including a beta to its stable release. Prereleases stay in Settings → General. First installs,
   unchanged versions, downgrades, Install automatically and Off get no available-update line. Dismissal stays per
   version (`available:<version>`). `announcesUpdate` in `shared/changelog.ts` is the one version rule; the updater
   applies the mode and dismissal. Guarded by `tests/updater.test.ts` and `tests/update-announcements.test.ts`.
