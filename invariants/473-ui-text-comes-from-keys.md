473. **UI text is never written into the code** (`ui-text-comes-from-keys`). Every word Follow-up's UI shows comes
   from a key in `shared/text/<area>.ts` (one file per area, each key `[English, note]`, all registered in `AREAS` in
   `shared/i18n.ts`) through `useText()`, a `t` parameter or `textNow()`, so a translation can reach it (invariant
   199). Converting an area keeps English byte-identical. `tests/i18n-guard.test.ts` holds every client file to its
   count of hardcoded UI text in `tests/i18n-baseline.json` (found by `scripts/i18n-scan.ts`): a converted or new file
   stays at none, no file gains any, and the count only goes down. 2026-12-15, the developer: step 3 of issue #461,
   every UI string behind a key and the English file posted for translators. Guarded by `tests/i18n-guard.test.ts`
   and `tests/i18n.test.ts` ([docs/translations.md](docs/translations.md#converting-text-and-the-guard)).
