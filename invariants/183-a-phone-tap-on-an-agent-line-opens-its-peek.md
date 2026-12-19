183. **A phone tap on an agent line opens its peek** (`a-phone-tap-on-an-agent-line-opens-its-peek`). On a phone a tap on
   an agent's line opens that agent's peek sheet (its current turn, Open chat) wherever the line is: the side panel's
   agent card, the larger view, Home. The line's own press (the agent card's select, a row's open) yields to it there;
   desktop has no tap (its peek opens on hover and focus), so select keeps working by click and keys. One rule decides
   it, `linePress` (`shared/peek.ts`), and every line that spreads its peek handlers builds its `onPress` with it.
   No peek where the agent's turn is already on screen (invariant 137). 2026-11-29 polish audit: the agent card's rows
   always passed `onSelect`, and `select ?? tap ?? open` picked select, so a phone's tap in the side panel never
   opened the peek; the harness check passed by matching the chat header's Open chat button. Guarded by
   `tests/agent-peek.test.ts`.
