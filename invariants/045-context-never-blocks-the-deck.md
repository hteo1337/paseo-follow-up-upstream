45. **More context never blocks the deck** (`context-never-blocks-the-deck`). In Catch up, asking for more context
   about a card (the Overseer or the card's agent) records the ask and moves the deck on to the next workstream at
   once; every card of the asked workstream waits. When the answer arrives (`context_reply`), the agent ends its first
   turn after the ask was delivered (`deliveredAt`, so a steered prompt counts) without it, or the ask fails, that
   workstream comes back as the very next card, right after the one on screen and
   never in its place. A card handled elsewhere meanwhile doesn't come back; Back still reaches a waiting card; a
   finished deck counts what is still getting context. The answer reaches the client on `follow.home-feed`, so nothing
   polls, and only the agent it was asked of (or the Overseer, for its asks) can answer. The session is pure
   (`shared/catch-up.ts`), so the screen, `catch_up_deck` and the tests agree. An ask open across a worker restart is
   re-derived from the queue's record, so none stays asking until the 30-day prune. 2026-11-17, Tom: "Getting more context
   may take a bit, so make it skip to the next workspace and then have the workspace come back to the top of the
   queue when ready." Guarded by `tests/catch-up.test.ts` and `tests/context-requests.test.ts`.
