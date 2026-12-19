156. **A stable hotfix ships from the last stable tag** (`stable-hotfix-from-the-last-stable-tag`). A fix stable users
   need before the next minor goes out as a patch cut from the latest stable tag, never from `main`, which carries the
   beta line's features: a `release/vX.Y.Z` branch from that tag, the approved `main` commits cherry-picked with
   `-x`, the curated notes and the bump in the release commit, CI green on the pushed branch (`ci.yml` runs on
   `release/**`), and `vX.Y.Z` tagged on that branch. The publish workflow
   (`.github/workflows/publish-npm.yml`) accepts a tag on `main`, or a stable `vX.Y.Z` on `origin/release/vX.Y.Z`
   (the same version), and nothing else; prereleases stay main-only. A stable publishes to `latest` only, so `beta`
   stays on the newer beta line. A push runs the workflow files of the pushed commit, so the branch carries both. A small PR on `main` then adds the hotfix's CHANGELOG section and removes its shipped fragment, so the
   next stable counts from it. 2026-11-28: 2.5.0 was `latest` and `main` held 2.6.0's betas, and a release could only
   be tagged on `main`. Guarded by `tests/stable-hotfix.test.ts` (the workflow's own check run against a real git
   repository; the publish helper's dist-tags) ([docs/releasing.md](docs/releasing.md#stable-hotfix)).
