959. **Every relative path a script names resolves** (`script-paths-resolve`). Each relative static import, `import()`,
   `require()`, `tsImport(...)` and `new URL(..., import.meta.url)` in `scripts/` (the scenes in `scripts/shots/`
   included) points at a file that exists, so moving a script can't leave a stale path that fails only when that
   script runs. 2026-12-16: the move of the scenes into `scripts/shots/` left `activity`, `brief-design`, `prs-gitlab`
   and `restart` with `scripts/`-relative paths (`../shared/…`, `../package.json`). Guarded by
   `tests/script-paths.test.ts`.
