247. **A turn-end check never interrupts** (`a-turn-end-check-never-interrupts`, `our-send-is-never-the-developer-s-stop`).
   A queued turn-end check (`turn-end:<agent>`, a provider without the hook, `server/turn-end.ts`) is about one turn: it
   never goes into a running turn (Paseo steers a message in and force-cancels a turn that doesn't settle within 2 s),
   and once the agent started a newer turn it is dropped, since that turn's own end is checked (`turnEndDelivery`, in
   the queue's `message` channel; by turn id, or, for a turn end Paseo reports without one, by a turn started after
   the check was queued). A cancel that follows Follow-up's own send to that agent within `OUR_SEND_CANCEL_MS`
   reads as `replaced`, never the developer's Stop (`ourSendCanceled`, `MessageQueue.lastSendTo`), even before the
   newer turn is seen. 2026-12-03 harness: the check went into the developer's next turn, Paseo force-canceled it, the
   newer turn wasn't visible yet, and the workspace was held with "You stopped the main agent". Guarded by
   `tests/turn-end-never-interrupts.test.ts` ([docs/workspaces.md](docs/workspaces.md), [docs/hooks.md](docs/hooks.md)).
