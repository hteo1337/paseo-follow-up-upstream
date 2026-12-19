172. **The Chat section keeps what it read** (`a-chat-section-keeps-what-it-read`). The Chat section's body has one steady
   height from the layout tier (`stepsHeight`), whatever it holds, and scrolls inside: it opens at the newest step and
   stays pinned there unless the developer scrolled up (then Latest takes them down). What it read is kept per agent
   for the app session (`useTurn`, `TURN_CACHE`), so a fold, an unfold, a remount (switching rows on Home,
   reopening the tab) or a switch back paints at once and refreshes in place, never passing through a spinner; a first
   read shows one only after 300 ms, and a failed refresh keeps the rows. **A read with nothing saved says so**
   (`a-read-with-nothing-saved-says-so`): an unloaded agent with no saved transcript (`follow.agent-turn` answers
   `turn: null`) is a finished read, never a spinner; one function decides where a read stands (`turnPhase`,
   `shared/turn.ts`) for every surface that draws one (the Chat section, the peek, the Overseer's pane), each saying
   `NO_SAVED_TURN`. 2026-12-05 (the sending renders): the Chat section spun for good on a closed agent with no
   transcript while its peek said there was none; guarded by `tests/no-saved-turn.test.ts`. Show earlier messages reads one more turn back
   (`follow.agent-turn` `turns`, at most `MAX_TURNS`, never waking the agent, invariant 1) and keeps the view where it
   was. Every message reads in full: Show more opens a long one in place, never a dead "…". Its header (in the agent card, the selected agent's row: one header line, never a second) has one button that opens the agent's own
   chat tab through the surface's `openAgent` (never a second way to navigate). **Beside that same agent's chat it isn't
   repeated** (`a-chat-beside-isn-t-repeated`): the side panel next to Paseo's view of the agent the card shows leaves
   Chat (and its reply box) out and keeps the agent rows; another agent's Chat, Home, the tab and phones still show it.
   A workspace panel isn't told which agent is beside it, so the signal is Paseo's public composers: the focused
   composer is that agent's (`useChatBeside`, `client/composers.ts`; never hidden on a host without them). 2026-11-29, the developer:
   "It's a bit jittery, sometimes just collapses and loads, when collapsed and opened it loads again"; `useTurn` reset
   to nothing on every fold and the card remounted when it changed column. Guarded by `tests/chat-keeps.test.ts`
   (fails on 2.6's `useTurn`), `tests/turn-fold-full.test.ts` and `scripts/screenshots.mjs --only chat-section` (the
   steps' box the same height in every shot).
