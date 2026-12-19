20. **Put in chat never rewrites a draft** (`put-in-chat-never-rewrites-a-draft`). Put in chat never calls
   `setPrompt`: it focuses the agent's composer at the end of the draft and inserts the answer (after a blank line
   when there's a draft), does nothing when the exact answer is already there, and falls back to Copy when the
   composer can't come on screen (`putInChat`, `shared/put-in-chat.ts`). What it puts there is a draft, not an answer
   (invariant 292, which supersedes this rule's old "an answer leaves Needs you only when delivered" part). Guarded by
   `tests/put-in-chat.test.ts` ([docs/needs-you.md](docs/needs-you.md#a-draft-is-not-an-answer)).
