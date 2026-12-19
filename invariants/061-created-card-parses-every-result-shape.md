61. **A created card parses every result shape Paseo sends** (`created-card-parses-every-result-shape`,
   `every-tool-result-reads-through-one-normalizer`). Every reader of a tool call's result (the created card, the Done
   card and question rows, artifact receipts and their titles) reads it through `toolResult` (`shared/tool-result.ts`),
   never `detail.output` directly. Paseo hands Claude's result as `{ output: <parsed JSON>, files? }` and Codex's as the
   raw MCP result, whose text has Paseo's `<key>_count=` summary in front of the JSON and whose object is in
   `structuredContent`; a plain string comes from other paths. Tests use fixtures captured from a live daemon
   (`tests/fixtures/paseo-tool-results.ts`), never an idealised shape. 2026-11-19, Tom: "When creating an agent, it shows
   a creating-an-agent timeline item, but when the agent is created, it disappears." The card's parser expected a bare
   JSON string, so every completed create fell back to Paseo's plain row inside the "N tool calls" group; on Claude
   the same misread hid the Done card and question ids, and artifact publish receipts named nothing. Guarded by
   `tests/tool-result.test.ts` (every reader over every shape, and a sweep for direct `detail.output` reads).
