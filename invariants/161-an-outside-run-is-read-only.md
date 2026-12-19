161. **An outside run is read-only** (`an-outside-run-is-read-only`). Follow-up reads another plugin's run (Progress
   first, [docs/outside-runs.md](docs/outside-runs.md)) and never writes its files, runs its scripts, presses its install
   buttons or calls its tools. Only `server/outside-runs/` and the agent hook's re-read open those files, and only to
   read; an answer to one of its asks reaches the asking agent as the owner's own message through Follow-up's queue, and
   the agent records it there. Guarded by `tests/outside-run-reader.test.ts` (a real read leaves Progress's folder byte
   and mtime identical; no write call under `server/outside-runs/`; only the reader names the folder).
