90. **Dispatch needs a click or a confirmed plan** (`dispatch-needs-a-click-or-a-confirmed-plan`). New creates a
   workspace only from the developer's click (`follow.dispatch` from the dialog) or an agent's confirmed plan (the
   `dispatch` tool: a dry run first, then confirm with its plan id). The plan freezes the resolved project and the
   instructions' hash; a confirm whose project or instructions changed since is refused. Preview, sources and Settings →
   New work only read. The Overseer's own dispatch also passes its new-workspace gate (invariant 105). Guarded by
   `tests/dispatch-flow.test.ts` and `tests/overseer.test.ts`.
