199. **Follow-up's text follows its own language** (`follow-up-text-follows-its-language`). Every converted UI string
   (phase 1: the moves Sign off, Sign off & next, Later and its times, wherever they render: the pill, Home's pane head
   and phone dock, Catch up, the row menu, ⌘K; and the Language setting) comes from one layer, `shared/i18n.ts`, in
   the language Display `language` picks: Same as Paseo (the default) reads the app's language from the host's
   `client.i18n` (never a host hook, invariant 303), any
   other choice is Follow-up's alone, so a language Paseo doesn't offer can still ship. A lookup falls back key by key
   to English and never shows a raw key; resources keep the SDK's `defineTranslations` shape; a word with several
   meanings has a key per meaning; agent-facing text stays English. Settings shows the Language row only once a second language ships
   (`languageRowShown`). `set_display` sets it (planned) and accepts only
   shipped languages; a stored one no longer shipped still parses and reads English. Issue #461 asked for a language
   Paseo doesn't offer, which the SDK alone could never show. Guarded by `tests/i18n.test.ts` (a test-only locale
   switches the moves, every key has a translator's note, every locale file has only known keys, the export is
   current) and `tests/agent-parity.test.ts` ([docs/translations.md](docs/translations.md)).
