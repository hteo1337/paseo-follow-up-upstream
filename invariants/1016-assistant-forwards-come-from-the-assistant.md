1016. **The Assistant's forwards come from the Assistant** (`assistant-forwards-come-from-the-assistant`). When the
   Assistant passes the developer's words to an agent (`send_to_agent`), Paseo gets the Assistant's own agent as the
   sender (`from` on the queue item, `sourceAgentId` on the send), so the agent's chat shows Paseo's "Sent by" bubble
   and never a bubble that reads as the developer typing there. The sender is always a real agent Paseo knows; Follow-up
   never writes Paseo's marker itself. Under that header the words open with `From the developer:` (the header already
   names the Assistant); where Paseo can't name the sender (a host without `agentMessageProvenance`, before Paseo
   0.21.5; the Assistant's agent not loaded or archived; an agent on another host) the forward goes as today's plain
   message opening `From the developer via the Assistant:`, never dropped and never an error. Either way the agent
   reads whose words they are. The shorter line is a forward only inside an agent sender's shapes; the developer typing
   it is still the developer (`SENT_FORWARD_PREFIX`), and the long line keeps working in every shape for messages
   already sent. Every reader classifies the delivery as `overseer-forward` in both shapes Paseo gives it (the
   marked message and the projected `agent_message` call, `forwardNote`), never as another agent, and it counts as the
   developer only through the ledger, which matches the projected call's id. A part with a sender is its own envelope.
   2026-12-17, the developer: "when agents receive messages from the assistant, make it look nice, at least like it
   looks when subagents send messages to the daddy agent"; the same day, the review: shorten the line under the header,
   prove the fallback. Guarded by `tests/assistant-forward-sender.test.ts`.
