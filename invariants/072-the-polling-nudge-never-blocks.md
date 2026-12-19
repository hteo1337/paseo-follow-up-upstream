72. **The polling nudge never blocks** (`the-polling-nudge-never-blocks`). The PostToolUse hook (already run for every
   tool, so no new process) adds context once per turn when a shell command polls GitHub for CI (`pollsGithub`,
   `server/agent-hook.mjs`); a single `gh pr checks` never nudges, and nothing is ever blocked. Guarded by
   `tests/wait-for-checks.test.ts` (polling and non-polling shapes, the hook end to end).
