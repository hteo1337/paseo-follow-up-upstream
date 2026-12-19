1024. **The worker's code is one byte a character** (`server-bundle-is-latin1`).
   The server bundle Paseo compiles from `index.server.ts` holds no character above U+00FF. The worker keeps the whole
   bundle as one V8 string, and V8 stores a string one byte a character only when every character fits in Latin1: a
   single arrow in a comment doubles the bundle's ~4.4 MB in every worker. esbuild already escapes non-ASCII in string
   and template literals, but it keeps many comments as written and leaves regex literals alone, and Follow-up can't set
   Paseo's esbuild options. So the sources the server bundles write comments in ASCII (`->`, `...`, `-`) and regex
   characters as `\u` escapes; UI text in strings stays as written. 2026-12-17: 2.9.0-beta.9's publish read the worker
   idle at 235 MB against a 231 MB budget; its heap held the bundle as an 8.6 MB two-byte string because of 454 such
   characters. Guarded by `tests/server-bundle-latin1.test.ts` (bundles the way Paseo does, fails naming each file).
