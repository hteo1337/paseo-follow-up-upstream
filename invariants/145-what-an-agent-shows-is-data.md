145. **What an agent shows is data, bounded and kept** (`what-an-agent-shows-is-data`). A card (`show_card`,
   `server/cards.ts`) is typed blocks checked against a strict schema: no HTML, no styles, no scripts, links http(s)
   only, Markdown with HTML off. Media is a workspace-relative path that must stay inside the workspace after
   resolving symlinks, typed by its bytes, copied into Follow-up's data folder by hash when shown, and never loaded
   from a remote address. Every limit (12 cards a workspace, 12 blocks, 50 rows by 8 columns, 8 MB an image, 60 MB a
   video, 80 MB a card, 200 MB a workspace, 64 KB of JSON) refuses with the limit and what to do, and a refused call
   leaves the card as it was; a missing file draws as missing rather than failing the card. Card text reaching another
   agent comes wrapped as content an agent wrote for the developer (`CARDS_NOTE`). On screen a card always says it is
   an agent's: its header has a muted ? beside the ⋯ whose words (`cardHint`, `shared/card-view.ts`, one source) say
   which agent made it to show its work and that ⋯ → Remove takes it away, shown on hover, focus or a tap.
   2026-11-30, Tom: a card should say what it is "so the user won't think 'what the hell is this'". Guarded by
   `tests/cards.test.ts`, `tests/card-view.test.ts` (the words) and `tests/native-render.test.ts` (the real card's ?,
   its tap and another agent's name).
   **A full-window layer covers the window** (`a-full-window-layer-covers-the-window`): a card's image viewer, and any
   other layer meant to cover the whole window (the attached-image and notes viewer, New's desktop dialog), draws at the
   top of the page through `FullWindow` (`client/full-window.tsx`, a Modal, which react-native-web portals to the
   body), never `position: fixed` where its opener sits; nested ones stack, the topmost taking focus and Esc.
   2026-11-30, beta.12, the tab's two columns: a card's enlarged image sat under the other column's cards, shifted left
   and cropped, Previous and Next mid-window, because each card's column slot is its own stacking context
   (`client/float-over.ts`) and the fixed layer was drawn inside it. Guarded by `tests/full-window.test.ts` (the real
   viewers in a Modal; no fixed box in the client outside `FIXED_OK`) and the `card-viewer-*` shots (`--only cards
   --shot card-viewer`: the viewer topmost at its corners and centre, covering the window, Close, Esc and the arrows).
