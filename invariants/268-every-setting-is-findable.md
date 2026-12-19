268. **Every setting is findable** (`every-setting-is-findable`). One field on top of every settings category searches
   every category (`client/settings-search.tsx`), from one index read from the settings screens themselves, never a
   hand-kept list: `scripts/settings-index.mjs` walks the JSX from each category's branch in `FollowSettings` across
   the components it renders (TypeScript 5's parser), and writes every `SettingsSection`, `Disclosure` and settings row
   (switch, select, action, input, row; a section's header switch belongs to it) with its label, hint, choices,
   section and folds to `shared/settings-index.mjs` (`npm run prepare` / `scripts/build.mjs`). A label the walk can't
   read fails the build's test until it is static or listed in `UNREAD_OK` with why (a data row: a project's name);
   rows drawn from a table (the Helper agents' roles) come from that table (`TABLES`). Matching is the one matcher
   (`tokenMatch`, invariant 28): case, word order, partial words and a typo are forgiven, a few plain words per setting
   (`SYNONYMS`, ids checked) and verbs like "turn off" are optional and lift switches; results are grouped by category,
   the best hit's group first, the matched words marked. A pick opens the setting's folds, switches to its category
   (Paseo's own tab on 0.16, `settings-link-lands-on-its-category`) and on web scrolls its row to the middle and marks
   it; the open category stays mounted but hidden while searching, so Escape or clearing returns to it as it was.
   Agents get the same answers: `find_action` with a query adds the settings it names (`settingsForAgent`). 2026-12-05,
   the developer: "We have a lot of settings now, add an option to search through all the settings easily". Guarded by
   `tests/settings-search.test.ts` (the committed index is a fresh build, every static settings row in `client/` is in
   it, every setting is found by its label, matching, picking, the row reveal and its mark on a fake page, find_action).
