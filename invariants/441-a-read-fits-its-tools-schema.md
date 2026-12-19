441. **A read fits its tool's schema** (`a-read-fits-its-tools-schema`). Every outside read (a recipe's read, Ask's
   calls, setup's test read) goes through `shapeArgs` (`shared/tool-args.ts`) inside `SourceDirectory`, on either host:
   only the inputs the tool's schema lists, each converted to the type it asks for where that is plain (text to a list
   of single words with quoted phrases whole, a list to text, "20" to 20), and search operators (`to:me`, `from:…`,
   `after:…`) moved into the tool's operator field (`filters`) when it has one. What still doesn't fit is refused before
   the call (`ToolArgsError`, naming the field); Ask's plan check uses the same rule (`argProblem`). Discovery keeps an
   input's item type and allowed values (`ToolParam`). Readers stay generic: they find tools by shape and write one
   argument set for every shape. A failed read says why in plain words (`readFailure`: the tool's own error, else
   mcpproxy's stderr), never the command line, which stays in `SourceReadError.detail`. Setup's cards keep a row's name
   whole: a short state sits beside it, a longer one goes under it (`stateInline`), wraps, breaks long tokens and is
   clamped to `VALUE_LINES` with More; a failure's whole message is behind Details. 2026-12-13: a chat server changed its
   search's `keywords` from text to a list, setup's test read sent `keywords: "to:me"`, and the card showed mcpproxy's
   command line beside a label squeezed to one letter per line. Guarded by `tests/source-read-schema.test.ts`
   ([docs/morning-brief.md](docs/morning-brief.md#sources)).
