942. **Every import between the harness scripts resolves** (`script-imports-resolve`). A named import from one
   script under `scripts/` names an export of the script it imports from (following `export * from`). The scripts are
   plain `.mjs` that tsc never checks, and many run only by hand, so a dropped export breaks a script without any test
   failing. 2026-12-16: `scripts/measure-tokens.mjs` and the agent-guidance check (retired since) failed at load because
   `scripts/agent-check-harness.mjs` stopped exporting `codexLog` (ac8430c7); it was found while remeasuring the turn-end
   report's token cost. Guarded by `tests/script-imports-resolve.test.ts`, which parses the scripts and never loads them.
