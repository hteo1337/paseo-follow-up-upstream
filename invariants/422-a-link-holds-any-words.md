422. **A link holds any words** (`a-link-holds-any-words`). A Markdown link's words run to the `]` that balances its
   `[` (`linkAt`, `shared/markdown.ts`), so they may hold brackets, an image and line breaks (read as spaces), as review
   bots write them: `[`, newline, an image (`<img>` or `![]()`), words, newline, `](url)`. An image inside a link is
   part of the link (its span carries the `url`, `ownImage` is false): RichText draws it as a link-coloured image glyph
   before the link's words, never a thumbnail or a raw link, its alt shown only when the link has no other words and
   naming the link for a reader; a card's runs read it as the link. Every surface that renders Markdown (a PR's
   description, its conversation and review threads, agent text) goes through this one parser (invariant 187). A link
   across a blank line is not a link, as on GitHub. Emphasis nests the same way (`emphasis`): a marker run is one unit,
   an opener met inside is matched first, a closer run longer than its opener closes with its leading markers, so
   `*Made by **Name***` is italic around bold and `***x** y*` bold inside italic, for `*` and `_` alike; nesting past
   `EMPHASIS_DEPTH` reads as typed and a parse memoises per position, so unclosed markers stay linear; one bracket walk
   records the `]` (or none) of every `[` it passes, so unmatched brackets stay linear too. 2026-12-12, the
   developer on a review bot's comment: the page showed the raw `[`, the image and words, then `](` and the whole URL;
   the same review found a footer's `*… **Word***` drawn as italic then a raw `*Word***`. A link's image acts as the link:
   `[![x](img) View the run](url)` opens `url` and is named by its words, never "Open image". Guarded by
   `tests/prs-filter-links.test.ts` and `scripts/screenshots.mjs --only prs-links`.
