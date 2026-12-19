188. **The `/` list floats over the chat** (`the-slash-list-floats`). The reply box's `/` list (`SlashCommandList`,
   `client/slash-commands.tsx`) is drawn out of the layout flow, anchored to the top of the composer it belongs to, and
   rises over the chat above it, best match nearest the words: opening or filtering it never changes the size of the
   card or pane holding the box, and the field never moves. When fewer than three rows (or the whole list, if shorter)
   fit above and below has more room, it opens below the box instead (`listPlacement`): best match at the top, the
   agent card letting it out past its edge over the cards after it, its column slot rising with it (`client/float-over.ts`), ↑/↓ moving the way the
   rows look (`arrowOnScreen`); native opens above only. Its height is capped to whole rows within the room between the box and the
   nearest edge above that clips it (the agent card, a scroll view, the visible viewport over a phone keyboard;
   `roomAbove`, `listHeight`), at least one row, so it never draws past the card. It stays in the composer's tree, not
   a portal, so the field keeps focus and its keys (↑/↓, Enter, Tab, Esc). Every reply box gets it (Home's pane, the
   tab, Home's phone dock, a card's reply); the side panel draws no reply box. It follows the `/` word at the caret
   anywhere in the message, as Paseo's composer reads it (`activeSlash`, Paseo's `findActiveSlashCommand`): a `/` at
   the start or after whitespace, no space, slash or quote up to the caret (a path or `and/or` never opens it);
   mid-message it offers skills only; a pick replaces only that word and keeps the rest of the message. 2026-11-30:
   typing `/` grew the whole chat card while the list was open and shrank it after (the list sat in the composer's
   flow), and a `/` after a space or newline mid-message showed nothing (`slashQuery` matched the whole text). Guarded
   by `tests/agent-commands.test.ts` (out of the flow, the height cap, the clipping edges, the `/` word at the caret,
   the in-place pick) and the `slash-float-*` shots (`--only slash-commands`: card height and field position
   unchanged, list inside the card, the mid-message list).
