187. **Agent text renders its Markdown everywhere** (`agent-text-renders-its-markdown`). Every surface that shows text
   an agent wrote (a question and its title, a reply in Needs you, an Activity line and note, a card, PR or workspace
   title, a Chat row) draws it with `RichText`, and every `RichText` reads it as Markdown through one inline parser
   (`shared/markdown.ts` `parseInline`; card text's `shared/card-md.ts` reads its marks with it too): no raw backtick
   or `**` reaches the screen. Short text (`plain`, a search hit, three lines or fewer) stays one `<Text>` that clamps
   exactly, marks styled and blocks run inline, so a one-line title keeps its code and bold; longer text lays out its
   blocks. 2026-11-30, live on 2.6.0-beta.12: Needs-you titles and replies and Activity's "Task done" notes showed raw
   backticks (Markdown was opt-in, `markdown={colors}`, and only the Chat section opted in), and a bullet starting
   with bold inline code showed its asterisks (the closing-marker scan started one past the opening backtick and
   skipped the closing `**`). Guarded by `tests/markdown.test.ts` (the parser case, every RichText mode, the one-parser
   scan) and `tests/rich-text.test.ts` (agent-written fields, titles included, never in a plain `<Text>`).
