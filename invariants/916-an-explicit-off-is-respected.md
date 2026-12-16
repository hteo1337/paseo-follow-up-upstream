916. **An explicit off is respected** (`an-explicit-off-is-respected`). When the developer set the host's Enable tools
   off (`daemon.tools.enabled: false`, what Paseo's Settings → host → Agent tools writes) or a provider's Paseo tools
   off (`agents.providers.<id>.paseoTools.enabled: false`, by exact id), Follow-up offers that agent none of its tools:
   no native tools and no stdio bridge (`toolDelivery` in `server/native-tools.ts` returns `"off"`,
   `explicitToolsOff`), Wait attaches nothing (`server/wait.ts`), and an ACP agent gets no instructions tool. The
   session runs with `FOLLOW_UP_TOOLS=off`; its system prompt (or first turn-end message) carries invariant 911's line
   with which switch and where to turn it on, and Settings → Agents and invariant 913's notice and card treat it as a
   session without the tools (`SessionCapabilities.record` `off`). An unset or default setting, the legacy
   `daemon.mcp.*` keys and a `disabledTools` entry keep today's delivery, the stdio fallback included. 2026-12-16 (the
   lead's ruling on the tools-blocked report): Follow-up slipped its tools in through its bridge after the developer
   turned Paseo's tools off for a provider. Guarded by `tests/respect-tools-off.test.ts`.
