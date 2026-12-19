137. **A peek is bounded and never wakes** (`a-peek-is-bounded-and-never-wakes`). Hovering (or focusing) an agent's
   line shows that agent's current turn, drawn like its chat (`client/turn-view.tsx`, one fold in `shared/turn.ts`).
   It reads a loaded agent's live timeline (one tail read and one subscription per open peek, gone when it closes,
   re-reads coalesced) and an unloaded agent's saved transcript through `follow.agent-turn`, never the daemon's
   timeline, so a peek never loads an agent. Nothing is read until the line's 350 ms intent fires, and the turn is cut
   to `TURN_ROWS` rows and `TURN_STEPS` steps per run, whatever its length. No peek where that agent's turn is already
   on screen (`timelineOnScreen`: Home's selected row, a surface's mark, the chat beside it). Guarded by
   `tests/agent-peek.test.ts`.
