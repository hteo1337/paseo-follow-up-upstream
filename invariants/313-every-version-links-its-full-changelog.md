313. **Every version links its full changelog** (`every-version-links-its-full-changelog`). In What's new and the
   release notes every version ends in one Full changelog link to its own GitHub release
   (`versionReleaseUrl(releases, tag)`, `<releasesUrl>/tag/v<tag>`), added by the code for every stable version, and
   for an rc while it runs or is on offer to its own tag (`FeedNote.tag`, `notesFeed`'s `offered`), because X.Y.Z's
   page doesn't exist until X.Y.Z ships. No release pages known (`releases` null): no link. Nobody writes one by
   hand: check:notes refuses a curated line that links a release page or says "More in the full changelog"
   (`handChangelogLink`, `scripts/release-notes.mjs`), which would show twice and, on the GitHub release itself, link
   to itself. 2026-12-08, the developer: "Maybe put that in every version mechanically, so the user could go the the
   full release notes if he wanted"; 2.6.0 and 2.7.0 had hand-written lines, which showed as dead text (invariant 120),
   and other versions had none. Guarded by `tests/changelog.test.ts` and `tests/native-render.test.ts`.
