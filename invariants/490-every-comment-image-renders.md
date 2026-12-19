490. **Every comment image renders** (`every-comment-image-renders`). Every image in a PR's words (invariant 443),
   review bots' badges included, is drawn in the pane: PNG, JPEG, GIF, WebP and SVG, from GitHub's signed hosts, its
   camo proxy, another https host a read paired, or GitLab. An SVG is drawn only when `safeSvg` (`shared/images.ts`)
   passes it: drawing elements only, no event attribute, script, foreign content, DOCTYPE or entity, and every
   reference inside the file or an inline raster; it travels as a data URL like any other image and no token reaches
   the client. A badge (at most `BADGE_MAX_H` pixels tall, read from the bytes by `dataImageSize`) sits inline at the
   text's height (`InlinePicture`, `client/text-image.tsx`), inside its link when it has one; an inline image taller
   than `BADGE_H` (a bot's button, drawn at 2x) draws at half its pixels up to `BUTTON_MAX_H` (`inlineHeight`), so its
   own words read; a bigger image keeps invariant 443's fitting. An HTML `<a>` around an image stays its link
   (`bodyMarkdown`: `[![alt](src)](href)`), and
   pairing skips images inside HTML comments and reads an `<img>`'s `&amp;` as GitHub's canonical address. An image the
   daemon can't read is its alt text, a link to where it lives or the link it sat in, never an image glyph, which reads
   in the pane as a broken image; outside the pane agent text keeps its chip (invariant 185). 2026-12-15, the
   developer: "also images in comments are still not loading": a bot's summary drew its linked "Fix with …" button as
   an image glyph and its alt (the `<a>` was dropped), and an inline comment's severity badge, an SVG, was refused as
   "not an image". Guarded by `tests/comment-images.test.ts`.
