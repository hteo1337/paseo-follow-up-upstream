1054. **A PR whose worker is byte-identical to its base's is never judged on memory** (`same-server-skips-memory-gates`).

Before the scale check, CI hashes what the worker runs at the PR's base (`resolvePairedBase`, the same-runner round's
base) and at its head (`scripts/server-fingerprint.mjs`), one hash per input: the server bundle compiled as Paseo
compiles it, with node_modules paths normalized (a linked node_modules writes longer paths into the bundle and nothing
else); package-lock.json; the package.json fields the worker, Paseo or npm pack read; paseo-plugin.json; CHANGELOG.md
(the worker parses it); every workflow job that runs the scale check (its runner, env at every level, Node setup, installs and commands; not its timeouts or comments); and the scale harness (test:scale's arguments and every file
under scripts/ the scale check imports or starts, except the build scripts, whose effect is the bundle's). When every input is equal, test:scale's and scale-live's memory gates
(idle, peak, the busy window's growth, burst-return) print their readings with a note that says so instead of judging,
so the same-runner round never starts. Any difference, or a fingerprint that can't be taken, judges exactly as before;
CPU, requests, wakes, sends, feeds and pages are always judged; no budget moves; the publish gate never reads the
fingerprint. 2026-12-18, the CI-health coordinator: a client-only PR whose compiled server bundle matched its base
byte for byte failed the paired idle check on runner noise ("the memory gates judged runner noise on code that didn't
change"). Guarded by `tests/server-fingerprint.test.ts` (the same tree twice is identical, a client-only change, a client build change, a timeout and a comment too;
each input changed alone differs in exactly that input, a scale job's NODE_OPTIONS, MALLOC_*, SCALE_* or CI_* env, runner, Node version, pins and commands among them; a linked and a real node_modules normalize to the same bytes;
only an identical result with a base skips; the CI wiring and the publish gate).
