# Vendored dictation client

A copy of the recorder from the paseo-dictation plugin (`client/session.ts`, `client/web.ts`, `client/host-mic.ts`,
`client/errors.ts`, `client/capture.ts`, `client/wave.ts`, `client/text.ts` and `shared/audio.ts`), from its `main` with
`fix/offline-never-loses` (#10) merged (the mic can end on its own, a dropped connection never loses a recording, the
phone app's own recorder).

**Synced from paseo-dictation `87bd1c3`** (its main, with #10). To sync again, diff that plugin from this commit to its new head and
copy the changed files (and their tests, `tests/dictation-kit-*.test.ts` here), then update this line. A new
sentence the recorder can show needs a text key in `engineWords` (`client/dictation-engine.ts`); the i18n guard
checks that.

Keep it a straight copy, so it can move into the plugin kit unchanged. The only edits:

- Import paths: `../shared/audio.ts` is `./audio.ts`, and `../shared/contracts.ts` is `./contracts.ts`, which holds
  just the two record types.
- `web.ts` keeps its parts in its own IndexedDB database, so Follow-up and the dictation plugin never send each
  other's parts.

A recording an earlier page left is sent with `finish` (no target here), so Follow-up's `finish` follows any id that
isn't the live recording and says when its text is ready.

Follow-up's own layer is `client/dictation-engine.ts`: which box owns the recording, reading it back from the host,
Download, the toast when a box closed first, and the bar's words in your language.
