120. **Release notes show what they're written with** (`release-notes-show-their-bold`). What's new and every
   version's notes render a line's `**bold**` as semibold runs (`inlineRuns`, `shared/changelog.ts`), an http(s)
   `[label](url)` as a link run (`url`) that opens where it points, and no markdown marker (`**`, a backtick) reaches the screen: not in a curated section, a bullets-only
   note or a version's one-line preview. 2026-11-26, the developer: 2.4.0's bullets lead with bold, and What's new
   showed them as plain text; a bullets-only note would have shown the asterisks. 2.4.0 still showed them plain: the
   parser emitted the runs, but `follow.release-notes`' schema (`releaseNoteSchema`) didn't list them and zod dropped
   them on the way to the app. Whatever the parser emits, the schema carries. Then the phone renders showed them plain
   while desktop showed them bold, from the same component: the DOM had `font-weight: 600`, but Paseo's phone layout
   puts `system-ui` first, the VM's `system-ui` was a regular-only font (WenQuanYi Zen Hei), and fontconfig synthesizes
   bold only from 700, so every semibold on a phone render (headings and buttons too) drew regular. A render shows
   weight: the harness browser's fonts come from `scripts/harness-fonts.conf` (set by `harness()`), and screenshots
   refuse to render when 600 draws like 400 (`fontWeightProblem`, `scripts/font-weights.mjs`). 2026-12-08, the
   developer: "the 2.7.0 release notes say 'More in the full changelog', but where's the link?": the parser reduced
   every link to its label and a run had no field for the address, so a link the notes were written with reached the
   screen as dead text (this invariant said "links read as their label"). A run carries what the line is written
   with, its link included, and the schema carries the run.
   **The notes read like one feed** (`notes-read-like-one-feed`): What's new and the release notes are one scroll, like
   Paseo's own: every stable version's curated notes, newest first (`notesFeed`), each under a header row with its
   number, an Installed pill on the running version and its date, then its intro as the first paragraph and every
   bullet, heading and image. Nothing folds: no "Show all", no folded older versions, no "See all release notes". It
   opens at the newest; older versions are a scroll away. Betas never appear (they ship no curated notes). The full
   changelog stays on the GitHub release pages: every release behind the header's open-in-browser icon
   (`releasesUrl`), each version's own behind its Full changelog link (invariant 313). The notes open those, and the
   links a curated note is written with; a screenshot opens the image viewer, never a browser. 2026-11-26, the developer: "make the release notes more like paseo's own, so no need to open any
   section in it, just release number and changes and I can scroll em all". Guarded by `tests/changelog.test.ts`,
   `tests/native-render.test.ts`, `tests/image-viewer.test.ts` and `tests/harness-fonts.test.ts`.
