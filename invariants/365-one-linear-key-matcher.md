365. **One Linear key matcher for free text** (`one-linear-key-matcher`). Every place that reads Linear keys out of
   prose, a title, a card, a meeting, a plan or the developer's message goes through `linearKeyMatches` /
   `linearKeysIn` (`shared/about.ts`), and branch names through `keysFromBranch`; nothing scans text with its own
   regex. A key counts when it is written in capitals and isn't a standard, an AI model name ("Sonnet-5.5"), a piece of
   a UUID or id (a hex prefix with a digit, or glued into a hyphenated run) or a version. Once Follow-up knows the
   Linear teams (`knownTeams`, `shared/linked.ts`: Linear's team list and the Linear items it holds), only those
   teams' keys count, in any case. The Overseer's start gate reads approvals through it, so keyless work the developer
   asked for is never refused because their words, or the Overseer's own card, held something key-shaped. 2026-12-10
   (#680): approvals read "SONNET-5" from a model name and "A9C1-4820" from an agent id as the only keys approved, and
   start_workspace refused the work the developer had just said yes to. A regex that checks one whole token (an RPC
   field, a pasted key) is not a scan and is listed with why. Guarded by `tests/linear-key-matcher.test.ts`.
