918. **Turning Paseo's tools on waits for a person** (`tools-turn-on-waits-for-a-person`). When the reason a session got
   none of Follow-up's tools (invariant 911) is a switch turned off in Paseo's own settings and still off in its config
   (the host's Enable tools, or that provider's Paseo tools: `turnOnTargets`, `shared/tools-off.ts`), Home's notice, the
   agent's chat card and Settings → Agents show Turn on beside it (`TurnOn`, `client/tools-off.tsx`). No other reason
   gets a button: not a provider that can't take tools, nor a guess (`sure: false`). It flips the switch only through
   Paseo's config API (`paseo.config.patch`, `server/tools-turn-on.ts`), never by writing Paseo's `config.json`, writes
   only what is still off, reads Paseo's answer back, and its result says to start a new agent. The host-wide switch
   reaches every provider on the host, so it asks first in a confirm line that says so. An agent's
   `turn_on_paseo_tools` is planned and its confirm only files an Approve/Decline row in Needs you (`OUTSIDE_CODE`,
   invariant 310); an agent can neither confirm nor approve it itself, and the RPC bridge refuses its direct call.
   2026-12-16: a developer was told their Paseo settings kept Follow-up's tools away and asked whether Follow-up could
   just take care of it. Guarded by `tests/tools-turn-on.test.ts` and `tests/agent-install-approval.test.ts`.
