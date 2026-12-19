484. **Paseo says what a session takes** (`paseo-says-what-a-session-takes`). On Paseo 0.21+ each session's own
   `agent.open.before` capabilities (`openCapabilities`, `shared/provider-support.ts`) decide how Follow-up's
   instructions reach it: `appendSystemPrompt` true puts them in the system prompt (no `hostSupports` question; a
   Codex older than 0.121 is still asked), false puts them in `follow_session_instructions`, and with no plugin tools
   (`tools` false) or that tool in `disabledTools` the first turn-end message carries them. `ACP_PROVIDERS`, Paseo's
   config (`isAcp`) and the host check are only the fallback for a host that sends none. **A tool policy that blocks
   Follow-up is said plainly** (`a-blocked-tool-is-said-plainly`): Follow-up's own tools on that session (the ones it
   attached, never another plugin's) that the developer's Paseo tool policy blocks are named to the agent in its
   system prompt, or in the instructions tool where there is none (`blockedToolsInstruction`), so it tells the
   developer instead of calling a tool it doesn't have; and to the developer in Settings → Agents' notes under the rows
   (`blockedToolsNote`, from what the last session on each provider said: `SessionCapabilities`,
   `provider-capabilities.json`), which the `agent_settings` tool returns as `notes` (agent parity). **Capabilities
   never leave changed**: a session-open result carries no `capabilities` (`withoutCapabilities`), since Paseo fails
   the hook on a changed one. 2026-12-15 (the Paseo 0.21 review, items 3 and 8): the ACP list was a guess per id, and
   a provider's tool policy (#12531) could silently hide `needs_you` from an agent told to call it. Guarded by
   `tests/open-capabilities.test.ts` (each 0.21 path, and the older host's fallback).
