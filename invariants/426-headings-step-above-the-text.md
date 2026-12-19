426. **Headings step above the text** (`headings-step-above-the-text`). A Markdown heading in rich text (a PR
   description, a comment; `client/rich-text.tsx`) is semibold, and h1-h3 are a size step above the text around them
   (`HEADING_STEP`, `headingStyle`: +3, +2, +1 px, line height scaled with it); h4-h6 keep the text's size. The parser
   carries the level (`shared/markdown.ts`). 2026-12-12, the live review: a description's "## Testing" read as a
   bold line of body text. Guarded by `tests/prs-design.test.ts`.
