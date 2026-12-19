923. **A Session Guard pause holds only its own agent** (`a-guard-pause-holds-its-own-agent`). A pause in Session
   Guard's state holds delivery to the agent it names and to no other: `SessionGuard.waiting` (`server/session-guard.ts`)
   matches by agent id only, never by workspace. The workspace is held (`guarded`, `mainBusy: "guard"`, "Waiting for
   Session Guard to resume this workspace") only by the main agent's own pause, as invariant 56 says for repairs.
   Another agent's pause that stopped work (a turn or background work, not `idle`) keeps the workspace busy, so Done
   waits for it; an idle agent's pause holds nothing beyond messages to that agent. A paused agent's own row still says
   when it resumes. 2026-12-16: an idle child paused at its account's limit held the whole workspace and a repair for a
   main agent running on another account. Guarded by `tests/guard-idle-child.test.ts` and `tests/session-guard.test.ts`.
