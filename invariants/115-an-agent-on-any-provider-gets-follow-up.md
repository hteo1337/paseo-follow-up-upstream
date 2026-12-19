115. **An agent on any provider gets Follow-up** (`an-agent-on-any-provider-gets-follow-up`). Paseo runs agents on
   Claude Code, Codex and many more (OpenCode, Pi, Oh My Pi, Copilot, Cursor, Kimi, Kiro, any ACP agent), and many
   developers have neither Claude nor Codex. Every Follow-up feature works on every provider Paseo runs: one capability
   model says how (`providerCaps`, `shared/provider-support.ts`: hooks, instructions, turn-end, Wait, read-only jobs),
   and no feature checks a provider id of its own. Tools, `needs_you` and the Overseer's tools attach to every provider
   (`withTools`, `withSessionMcp`; `FOLLOW_UP_TOOL_PROVIDERS` narrows it for the harness only). Instructions: a provider
   without Follow-up's hook gets all of the hook's SessionStart text in its system prompt on Paseo 0.17 (`hooklessParts`,
   `workspaceInstructions`); an ACP agent, which Paseo gives no plugin system prompt, gets the same text as the
   `follow_session_instructions` tool it is told to read first (`instructionsTool`), and nothing claims a system prompt
   it never received. ACP is decided from Paseo's config (`isAcp`, the `extends` chain), never from a list of ids alone;
   on Paseo 0.21+ the session's own capabilities decide instead (invariant 484).
   The Stop hook's checks (sync, `needs_you`, due tasks) run from Paseo's turn-end event for every provider without the
   hook (`server/turn-end.ts`): one queued message, only when something is due, never for the turn that message
   started (told from its prompt, so it holds across a worker restart), only to the agent whose turn just ended; the
   `needs_you` nudge only after a turn the developer started (2026-11-26, check-install: a repair's turn was nudged,
   and a reload between a nudge and its reply let the next nudge through). Wait attaches to every provider; outside Claude Code its command
   detaches itself. On every shell, the runner starts in its own session using Node's detached spawn
   (Linux and macOS), so launch-group SIGKILL cannot kill the receipt writer. `nodeRuntime` selects the executable
   and Electron's run-as-Node environment, including the stable AppImage path. Claude's launcher streams output,
   forwards TERM, INT and HUP to the runner's group, and reports its exit; a deliberate background-task kill stops
   the command and writes a receipt. SIGKILL cannot be forwarded, so the runner survives it. Other shells return
   at once with outputPath. Guarded by `tests/wait-jobs.test.ts` (Electron/AppImage launch, native signals to the
   launcher and group, and launch-group SIGKILL, with and without timeout). A job that reads other people's words
   runs wherever the provider promises it no tools (Claude Code,
   Codex and Pi through their CLIs, OpenCode through a session with every permission denied) and nowhere else
   (invariant 81); `providerNotes` says in one block only what a provider the developer has can't do, with what to do,
   never a pick the developer can't make. Every helper left on its default runs on a provider Paseo has
   (`runnableRole`), a picked one is never moved, and setup lists only providers that are there or in use, never
   Claude and Codex as missing. What only a hook can add mid-turn (the per-turn context, the polling nudge) is named,
   not faked. 2026-11-25, the developer: "There are people that have no claude and no codex, and use different
   providers too"; 2026-11-26: "If a user doesn't have Claude and Codex, say he has Pi configured with a Gemini model,
   he can use everything: all the helpers, all the agent features." Guarded by `tests/every-provider.test.ts` (each
   capability, Pi's and OpenCode's read-only jobs, the turn-end checks and their loop guard, a detached Wait run to its
   receipt, the ACP tool), `tests/any-provider-core.test.ts` (the real worker with only OpenCode in Paseo's catalog and
   no claude or codex command: nothing tries either) and `tests/session-prompt.test.ts` (every role, hookless: the
   system prompt is what the hook alone adds on Claude).
