1005. **A session without tools gets its real cause or none** (`real-cause-or-none`). When Paseo gives a session none of
   Follow-up's tools, `toolsOffWhy` (`shared/provider-support.ts`) never names a setting Paseo's config shows on, never
   names the agent endpoint for a provider that gets Paseo's tools natively (`NATIVE_TOOL_PROVIDERS`: Claude Code, Oh My
   Pi), and never says to restart Paseo. With every reason ruled out it returns only `unknown`: the settings are on,
   start a new agent, send us the Paseo version. The paths it models are Paseo 0.21.x's `resolveSessionToolSupport`
   (docs/settings.md lists them). 2026-12-17: a developer with every tool setting on was told their settings blocked
   the tools, and after #911 would have been told to restart Paseo, which didn't help. Guarded by the grid and native
   tests in `tests/tools-blocked-reason.test.ts`.
