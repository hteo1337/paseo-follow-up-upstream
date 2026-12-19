# Translations

One file per shipped language, `<code>.json`, in the shape of `en.json`. `npm run i18n:export` writes `en.json` (the
English to copy) and `en.context.json` (each string with a note on where it shows) here; both are generated and never
committed. See [docs/translations.md](../docs/translations.md).
