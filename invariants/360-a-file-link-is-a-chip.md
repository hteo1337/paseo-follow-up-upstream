360. **A file link in text is a chip that copies its path** (`a-file-link-is-a-chip`). A Markdown link to a local file,
   `[label](file:///path#L10-L20)` (Codex and Claude Code cite files this way), is never drawn as its raw link and never
   opened as a URL (`SAFE_URL` stays http(s) and mailto). The parser (`parseInline`, `shared/markdown.ts`) makes it a
   `file` span: the label, or the file's base name when the label is just the path, plus `:line` or `:from-to`; the
   span keeps the decoded full path with its lines. One component draws it, `FileRun` (`client/rich-text.tsx`), in
   every RichText and in agent cards (`client/card-blocks.tsx`): a monospace chip, the full path on hover and to screen
   readers, a click, tap, Enter or Space copies the full path. A `plain` line draws it as inert monospace text. A list
   item's wrapped lines rebuild the link from the span (`spansSource`), so a path with spaces, `%` or brackets reads
   the same after a wrap. 2026-12-10, an outside contributor: agents' file citations showed as long `file:///` text.
   Guarded by `tests/markdown.test.ts`.
