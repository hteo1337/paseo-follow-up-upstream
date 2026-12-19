983. **A failed agent check explains itself** (`a-failed-agent-check-explains-itself`, `a-dead-harness-login-is-named`).
   When a check that drives real agents fails, its evidence directory keeps each Claude transcript of the check's cwd
   and the tools each agent was given (`keepAgentEvidence`, `scripts/harness-agents.mjs`, under `<root>/evidence`), and a
   turn whose reply is the provider refusing the login fails at once naming the harness login and its login script
   (`agentAuthFailure`), never as an agent that skipped its tools. 2026-12-16: check-wait's adoption case failed on every
   local run with "its tool calls: []" while CI passed; the reason, "OAuth access token has been revoked", was only in a
   transcript under the harness login's config dir. Asked for as "Keep the agent's transcript and tools/list in the
   evidence dir on failure ... so the next failure explains itself." Guarded by `tests/harness-agents.test.ts`.
