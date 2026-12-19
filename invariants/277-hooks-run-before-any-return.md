277. **Hooks run before any return** (`hooks-run-before-any-return`). In every client component and hook, each hook call
   comes before the function's first early return, so every render calls the same hooks in the same order. No lint
   runs in this repo, so `tests/hooks-before-return.test.ts` parses every file in `client/` and `index.client.tsx` with
   `@babel/parser` (TypeScript here is 7.0, the native build, with no JS API) and fails on a hook in a statement after
   one that can return; a hook inside a nested callback is that callback's, not the render's. 2026-12-06, the
   view-r-misclick renders: answering a question from its chip on Home blanked Follow-up ("Minified React error #300",
   fewer hooks than expected), because `ChipLine`'s held-pick branch returned before two `useRef` calls; `HomeBody`
   returned for its catch-up, stats, queue and log views before a `useState`. Guarded by `tests/hooks-before-return.test.ts`.
