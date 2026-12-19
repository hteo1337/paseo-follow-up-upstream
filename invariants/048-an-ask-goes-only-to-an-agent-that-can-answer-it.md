48. **An ask goes only to an agent that can answer it** (`an-ask-goes-only-to-an-agent-that-can-answer-it`). A More
   context ask (the card's Ask, or `ask_context`) goes to the card's workspace main agent (`contextRecipient`,
   `server/context-requests.ts`; `CONTEXT_REPLY_ROLE`), the only role whose tool list has `context_reply`, so every
   answer can reach the card. Recovery agents and untracked agents (the Overseer among them) don't get
   `context_reply`, so no ask is routed to them; contributors get it only for a free question asked of them (`/ask` in
   their chat, invariant 124): a contributor's card still asks its main agent, an untracked workspace is
   refused with a way to its chat, and `target` on `ask_context` is accepted and ignored. A closed main agent is still
   asked (the queue resumes it, or fails the ask). An Overseer ask 2.2.0-beta.3 left open settles as `chat` on load.
   2026-11-17, Tom: "I chose to add context through the overseer and it worked badly"; the Overseer's reply was refused
   with "Tracking must be active". Guarded by `tests/context-recipient.test.ts`, which builds the tool list for each
   role.
