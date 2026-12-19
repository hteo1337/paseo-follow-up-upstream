1023. **A screenshot seed is a call the daemon accepts** (`a-seed-passes-the-daemons-rules`). Every `needs_you` call a
   screenshot scene seeds (`rpc("follow.needs-you", …)` in `scripts/screenshots.mjs` and `scripts/shots/*.mjs`) passes
   the rules the needs_you tool applies (`validateNeedsYou`, `shared/brief.ts`), so a rule change fails a unit test with
   the seed's file and line instead of a render. Only a scene's `--<scene>-before` branch (`before ? [old] : [new]`) may
   replay a refused seed, on purpose. 2026-12-17: the one-ask rules (2c927dbee, invariant 910) refused `ny-two`'s
   context beside its questions and `ptr-mixed`'s two joined asks; each refusal surfaced only as a `[System Error]` at
   seeding and took 15 scenes down in the full scan. Guarded by `tests/screenshot-seeds-valid.test.ts`.
