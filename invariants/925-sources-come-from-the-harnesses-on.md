925. **Sources come from the harnesses that are on** (`sources-come-from-the-harnesses-on`). The agent reader
   (server/source-hosts.ts) asks only the harnesses that are on in Paseo's provider settings for their MCP servers:
   the provider snapshot read through the SDK (`ProviderCatalog`, `enabledHarnesses` in server/agent-settings.ts),
   never Paseo's config file. A provider turned off in Paseo is never asked; while Paseo's providers aren't read yet,
   every harness Follow-up knows (Claude Code, Codex, Pi) is, and a missing CLI is skipped. Pi's servers come from
   `pi mcp list --json`, asked only after `pi --version` says 0.99 or later (an older Pi would take "mcp list" as a
   prompt), else from pi-mcp-adapter's own config file in Pi's agent folder, read, never written. Only Claude Code's
   servers are read: Codex and Pi have no per-call guard Follow-up can put on a turn (sources-are-read-only), so their
   servers are listed with a line saying why (`CODEX_ONLY`, `piOnly()`), and a read, a setup test or a sign-in on one
   is refused before any model turn. 2026-12-16, a Follow-up user: "For the sources discovery, can you add Pi? Maybe
   you can defer to what harnesses are enabled by the user's settings somehow?" Guarded by
   `tests/source-hosts-pi.test.ts` (Pi's list and the adapter's config parsed; the version gate; only enabled
   harnesses asked, all of them with no catalog; a Pi row off with its line on the Sources card and setup's scan; a Pi
   read refused with no turn).
