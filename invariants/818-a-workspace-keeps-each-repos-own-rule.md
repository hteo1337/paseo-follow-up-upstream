818. **A workspace keeps each repository's own rule** (`a-workspace-keeps-each-repos-own-rule`). The agent text of a
   workspace whose PRs span repositories (`PrWorkflowStore.agentWorkflow`, read by scopes.json, the hook, the bridge
   and `workspace_status` prWorkflow) never takes a rule from one repository for all of them: when the repositories
   differ, No review is named per repository (`noReviewRepos`), and a repository whose workflow or review command
   differs from the main one is named with its own (`elsewhere`, the checks line too). One rule across them all: the
   text is byte for byte what it was. #796: registering a PR in a team repository told the agent to stop merging its
   own PRs in a No review one. Guarded by `tests/per-repo-merge-rule.test.ts`.
