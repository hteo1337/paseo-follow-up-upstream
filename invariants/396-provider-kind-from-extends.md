396. **A custom provider is the provider it extends** (`provider-kind-from-extends`). Every check of what a provider
   gets (the hook, turn-end checks, instructions, Wait, the read-only job guard, the Codex hook check, the job session
   lock) reads the built-in provider that provider's `extends` chain in Paseo's config reaches (`baseProvider`,
   `providerKinds`, `shared/provider-support.ts`), never the id alone: an agent on `{ "extends": "claude" }` is Claude
   Code. The worker reads it whenever it reads Paseo's config (`setProviderKinds`), and Settings' catalog carries each
   provider's `base` for the client's rows. Two exceptions follow from the config: one whose env points Claude Code or
   Codex at another config home has no Follow-up hook there, so its turn-end checks come from the turn-end event; and
   its jobs run its own `command` and `env` under the same guard (`defaultRunner`, `server/ai-jobs.ts`), so a job uses
   its account, never the built-in CLI's. 2026-12-10, an outside report (#688): agents on a provider extending
   `claude` got every turn-end check twice (the Stop hook and a visible chat message), and Compass refused to run on
   it. Guarded by `tests/provider-extends.test.ts`.
