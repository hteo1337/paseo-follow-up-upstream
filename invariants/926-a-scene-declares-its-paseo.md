926. **A scene declares the Paseo it needs, and a phone shot is drawn at phone width** (`a-scene-declares-its-paseo`).
   A screenshot scene that uses UI a Paseo minor added (Paseo's sidebar view, Settings > Sidebar > Default view, is
   0.16+) says so with `paseo: <minor>` in its export (`scripts/shots/index.mjs`), and the preflight in
   `scripts/screenshots.mjs` refuses an older CLI by name before any shot runs, instead of each shot timing out on a
   click; or it skips those shots below that minor (`kit.paseo016`). A phone shot narrows the page itself (every shot
   opens at desktop width; `openSettingsAt` narrows to the size it's given) and `capture` fails a phone-named shot drawn
   at desktop width. 2026-12-16: harness-slot's default Paseo 0.15.4 ran overseer-setup, whose sidebar and phone
   settings shots timed out; on 0.16 its "phone" settings shot was a desktop frame. Guarded by
   `tests/screenshots-version.test.ts`.
