203. **Follow-up's own model use is bounded and recorded** (`follow-up-model-use-is-bounded`). Every model call
   Follow-up causes is one row of the usage record, `usage.jsonl` (`shared/usage-record.ts`, `server/usage-record.ts`;
   `readUsage` for a stats page): its jobs through `AiJobs` (Summaries, AI priority, Compass, Ask, Rename, a job agent),
   and the turns it starts in an agent (an Auto-send repair, the Overseer, a recovery agent), read from the agent's
   snapshot at the turn's end (`turnCause`, `server/turn-usage.ts`), and the Stop hook's bookkeeping continuation, which
   the hook records itself when it blocks (`stop-hook`, in the developer's own turns too; its tokens stay in the turn).
   That continuation is small and skipped when the turn already settled its batch: a settled `acknowledge_batch` counts
   as the turn's sync and its `needs_you` (`AgentHooks.acknowledged`, `settled-<agent>.json`), and its ask names the sync call, never the whole workspace context.
   A turn the developer started or sent is theirs and isn't one. Work nobody clicked (`trigger` background or schedule) is bounded: it stops at the rolling hour's ceiling
   (`MODEL_CEILING`) and while a Claude account is above its usage ceiling, and waits for the next hour instead of
   failing (`ceiling`, `usage`; read back from the record, so a restart never resets the hour). **Auto-send acts only on
   what appears after it is on**: every place that turns it on (following a new workspace, an install, the switch,
   `set_auto_send`) goes through `turnAutoSendOn` (`shared/settings.ts`), which takes a baseline
   (`Workspace.autoSendsBaseline`); the first complete PR read records the repair conditions already there, and each PR
   first read within `AUTO_BASELINE_SETTLE_MS` (30 min; an install finds or registers PRs after it follows) adds its own, and a batch
   of only those waits for the developer's Send on its Needs-you item (`backlogOnly`, `BASELINE_REASON`,
   `shared/send-decision.ts`), while a condition that appears later (a new failure, a new fingerprint) goes on its own.
   Turning it off drops the baseline. Workspaces that had Auto-send on before this keep their behaviour. A backlog is paced:
   Summaries ahead of time at most `SUMMARIES_PER_HOUR`, Auto-send at most `autoTurnsPerHour(maxAutoSends)` turns
   (`sendWait` `paced`, `PACED_REASON`) beside invariant 133's turns at once; idle and dormant workspaces get none. A
   click (`open`, `developer`) or an agent's call is never held, but counts. A new place that starts a model call goes
   through `AiJobs` or the turn record, or names why it is the developer's own work. 2026-12-02: a user installed
   Follow-up on a Claude subscription and saw about 40% of a 5-hour window gone within minutes, with no record of why.
   Guarded by `tests/model-use-bounded.test.ts`, `tests/auto-send-limit.test.ts` and `tests/agent-hooks.test.ts`.
