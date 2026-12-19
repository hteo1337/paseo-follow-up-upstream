36. **A message is saved before it is sent and reaches its agent exactly once**
   (`a-message-is-saved-before-sent-and-arrives-once`). Every message Follow-up sends an agent (Q and brief answers,
   repairs, Done checks, recovery, Overseer forwards) is a `queue.json` item before anything
   talks to Paseo (`server/message-queue.ts`). Everything due for one agent goes as one message (except a part sent as another agent, the Assistant's forward, which goes alone: invariant 1016), a part per item, each
   with its own header, separated by a line holding only `---`; answers first, and repairs only to an idle agent. The action
   replies once it is saved, never after a Paseo call, and so does Retry or Try now on a queued item: a channel's
   projection writes the record and anything that reaches Paseo (the brief's chat card) runs after the reply. The sender waits for the write that marks it `sending`, then
   sends. A send that never left (Paseo unreachable, no agent, a permission prompt, Session Guard) never fails: it
   retries 15 s, 1 min, then every 5 min (Paseo unreachable: a connect-only probe every 15 s, so it goes out within
   about 15 s of Paseo coming back), and at once on worker start and whenever the worker's connection reopens. Paseo does not refuse a
   resend by messageId (it skips only the timeline row; the provider runs the prompt again), so a send that may have
   left is never repeated blind: the agent's chat is read for its messageId first (an unloaded agent's transcript on
   disk, never waking it); a check that can't tell waits 15 s, 1 min, 5 min, then every 15 min, and never ends in
   Failed (invariant 44). The
   recipient is resolved when it goes out. Every card words it one way (`deliveryStatus`, `shared/queue.ts`).
   2026-11-16: an unconfirmed Q answer was never retried, and a card answer that timed out but arrived went out twice.
   2026-12-05: a turn-end check queued when the turn ended went out ahead of the developer's answer (now items sorted by
   age); `envelopeRank` (`shared/queue.ts`) puts answers first, then other now items, then repairs. The same day, Try now on a queued card awaited the card's chat update (a fresh agent read, then the append), so it
   replied after the daemon client's 10 s timeout while Paseo was slow.
   Guarded by `tests/message-queue.test.ts`, `tests/answer-ack.test.ts` and `INVARIANTS`
   ([docs/workspaces.md](docs/workspaces.md#the-message-queue)).
