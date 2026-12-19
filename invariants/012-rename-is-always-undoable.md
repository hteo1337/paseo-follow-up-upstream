12. **A rename is always undoable and never wakes an agent** (`rename-is-always-undoable`,
   `rename-never-wakes-an-agent`). Rename title with AI renames only on the developer's Rename (or an agent's confirmed
   `ai_rename`), records the title it replaced, and Undo restores that exact title for 24 h unless the workspace was
   renamed again since. Its suggestion reads stored data only, and its daemon calls are paged `fetch_workspaces` reads
   and `set_workspace_title`. **An id lookup never trusts an ignored filter**
   (`an-id-lookup-never-trusts-an-ignored-filter`): use the client’s `findWorkspace` or page workspace lists until
   the exact id is found or the list ends, including background workspaces when the client reports support. Guarded by `tests/rename.test.ts` ([docs/ai-roles.md](docs/ai-roles.md#rename-title-with-ai)).
   **A rename suggestion is always editable** (`a-rename-suggestion-is-always-editable`): repair quotes, punctuation,
   unlinked keys, key placement and length before validation; retry only unusable content and keep the best candidate
   with its rule hint. Only issue keys enter the RPC's bounded keys field, never artifact URLs. A developer's click
   is never refused as busy. Haiku runs without thinking; rejected replies log only rule codes, never name text.
   Guarded by `tests/rename.test.ts`.
