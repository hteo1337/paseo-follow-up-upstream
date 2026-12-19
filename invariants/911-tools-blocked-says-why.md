911. **A session without Follow-up's tools says why** (`tools-blocked-says-why`). When Paseo gives an interactive
   session none of Follow-up's tools (`capabilities.tools` false, Paseo 0.21+), the agent's line
   (`blockedToolsInstruction`, in its system prompt or `follow_session_instructions`) and the developer's note
   (Settings → Agents, `agent_settings`' `notes`: `blockedToolsNote`) name the reason, never "your Paseo tool settings"
   for every cause. `toolsOffWhy` (`shared/provider-support.ts`) tells apart what Paseo's `config.json` and the session
   say, in this order: the host's Enable tools off (`hostToolsOff`, read the way Paseo's config.ts reads
   `daemon.tools.enabled` and the legacy `daemon.mcp.*`), Paseo tools off for that exact provider id
   (`providerToolsOff`), the provider takes no MCP servers (`capabilities.mcpServers` false; Pi gets its own fix:
   0.99+ or pi-mcp-adapter). Where none is known (`sure: false`), every candidate it couldn't rule out is listed,
   numbered in the order to check, ending with the agent having opened before Paseo's agent endpoint was up (only for a
   provider that isn't native: `NATIVE_TOOL_PROVIDERS`); with nothing left, it says the settings are on (`unknown`, see
   `real-cause-or-none`). The words are one source (`toolsOffText`,
   text keys `settings.toolPolicy.why.*`, invariant 473) for the agent and Settings, each fix names where to click or
   what to edit, and ends with starting a new agent (Paseo picks a session's tools when it opens). Settings keeps the
   reason the last session on each provider saw (`SessionCapabilities` `toolsWhy`). 2026-12-16: a developer on Pi was
   told "blocked by your Paseo tool settings" while their settings were fine. Guarded by
   `tests/tools-blocked-reason.test.ts` (the Pi case fails on the old wording) and `tests/open-capabilities.test.ts`.
