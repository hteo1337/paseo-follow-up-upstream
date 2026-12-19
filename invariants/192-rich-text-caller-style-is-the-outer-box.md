192. **A RichText caller's style is its outer box** (`rich-text-caller-style-is-the-outer-box`). A caller's style on
   `RichText` splits once (`splitStyle` in `client/rich-text.tsx`): text props (colour, font, line height...) go to
   every piece of words inside, and layout (flex, padding, margins, width...) goes to the outer element only, never to
   a paragraph, heading, quote, list marker or item, `SpanBlock` or `TextImage`. A one-`<Text>` render keeps the whole
   style on that `<Text>`, since it is the outer element. 2026-12-01, the developer on 2.6.0-rc.0: a numbered list in a
   question card drew each number at the left and its words halfway across (the card passes `flex: 1`, and every
   inner piece took it, the marker too: a 50/50 split); an answer's `paddingLeft` indented a list item's words twice.
   Guarded by `tests/rich-text-caller-layout.test.ts` (every block shape under a caller's layout, the marker's size)
   and `scripts/screenshots.mjs --only md-list` (an item's words start within 24 px of its marker).
