469. **Updates are never hidden** (`updates-never-hidden`). An install Follow-up can't update (a Git checkout, a local
   folder, a source it can't tell) still shows Settings → General's mode and channel and setup's Updates step, disabled,
   with one line on why and the command that fixes it (`REINSTALL_COMMAND`, Copy command); no surface says "managed by
   your checkout" for an install that isn't one. Guarded by `tests/registry-updates.test.ts`.
