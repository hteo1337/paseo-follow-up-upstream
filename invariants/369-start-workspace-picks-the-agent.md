369. **The Assistant starts the agent the developer asked for** (`start-workspace-picks-the-agent`). `start_workspace`
   takes `provider`, `model` and `thinking`, the choices Dispatch's Agent chip offers, and passes them as the dispatch's
   own `agent` through the same Create PR, dry run and confirm; `dispatch` lists `agent` too. Every agent pick, the
   chip's included, goes through one check against Paseo's catalog (`resolveAgentPick`, `shared/agent-settings.ts`): ids
   or labels in any spelling come back as ids, and a pick that can't run here is a dry-run blocker naming what can.
   **A partial pick keeps the configured rest**: it's laid over the agent the action would start without it (the
   action's own, else New's default), so thinking alone keeps the provider and model, a model of the same provider keeps
   its mode and thinking (dropping a level the new model lacks), and only a change of provider (named, or a model only
   another provider has) starts from what the pick says. No catalog (not read, or a failed read) passes the pick through (unknown is not
   off). 2026-12-10 (#680): "run this on <model>, extra high" had no tool, so the Assistant created the worktree and
   agent itself and the new workspace sat under its own like a subagent. Guarded by
   `tests/start-workspace-agent.test.ts` and `tests/dispatch-flow.test.ts`.
