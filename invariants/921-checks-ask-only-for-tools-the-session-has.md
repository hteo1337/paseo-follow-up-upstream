921. **A check asks only for tools the session has** (`checks-ask-only-for-tools-the-session-has`). A session's
   Follow-up tools are fixed when it opens; its role, the inbox and the Display switches can change while it runs. No
   turn-end check, hook or notice asks an agent to call a tool its session doesn't have. At open, `withTools`
   (`index.server.ts`) records what each role can call in that session, after Paseo's tool policy
   (`hook-state/tools-<agent>.json`, `server/session-tools.ts`); `turnEndDecision` (`shared/turn-checks.mjs`) says a
   part only when the session has the tool it names (`PART_TOOLS`), for the worker's turn-end event and the Stop hook
   alike. A gone agent's records (`tools-<agent>.json`, `native-<agent>.json`) are swept at worker start once a day old (`sweepSessionFiles`); setup's "Seen on N agents so far" adds the swept count it keeps (`swept-native.json`), so the sweep never lowers it or drops that row. A root contributor's session gets `needs_you` attached while the inbox is on, so being made main needs no new
   session; when the agent's role lists tools the session still lacks (never one Paseo's policy blocks), it is told once per role, by whichever of a native tool result, a bridge result or the hook's prompt comes first, that they arrive with the next session. 2026-12-16 (#854): a contributor made main mid-session was asked by the turn-end check to call
   `follow_needs_you`, which its session didn't have; the agent stopped and the inbox showed "It didn't say what it
   needs from you". Guarded by `tests/checks-follow-session-tools.test.ts`.
