892. **A note from another agent is its own turn** (`a-note-from-another-agent-is-its-own-turn`). In the Chat section
   (and every surface that folds a turn), a note from another agent, in any shape Follow-up recognises (a user message
   with Paseo's agent-message marker or envelope, or Paseo's live projection, an `agent_message` tool call), is a
   "From <agent>" row that starts a turn and ends the reply before it. The agent's replies on either side are never
   joined; only streamed chunks of one reply are. The projected shape has one recogniser, `isAgentNote`
   (`shared/message-sender.ts`), shared by the inbox classifier, the turn-timeline cursor, Home's tail, linked-item
   extraction and the Chat section; no other file spells its shape. An Assistant forward in that shape is the
   developer's words, not a note (`forwardNote`, invariant 1016). 2026-12-16, the #886 renders: a main agent that got
   13 notes from its area agent showed one turn running every reply together ("come in.Noted; folding it into the
   plan.Noted; …"). Guarded by `tests/agent-note-turns.test.ts`.
