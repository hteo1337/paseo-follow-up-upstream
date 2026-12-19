174. **An ask outranks a PR flag** (`an-ask-outranks-a-pr-flag`). A flag that only reports news (`FYI_KEYS`: a merged
   or closed PR, a finish without an ask) never headlines while its row has an ask: the workspace's open question,
   decision or unsent answer (`isAsk`), or the agent's own asking brief. One rule in `flagHeadline`
   (`shared/headline.ts`) serves the pill, Home's row and the sidebar: the row's word is the ask's kind and the pill
   reads "Question Q1". The pill's popover then leads with the ask (the question stepper above Sign off, which is
   secondary on every device), and a question headline's line is left to the stepper, so Q1's title shows once.
   2026-11-29 polish audit (P1-1): Billing retries had an open Q1 and read "Merged 34m" on the pill, "Merged" on
   Home and the sidebar, with a filled Sign off over the question. **A row's word names who it waits on**
   (`a-row-word-names-who-it-waits-on`): a person item's row reads "Reviewer" or "Person", never the generic "Blocked"
   (`Headline.word`, read through `rowWord` on Home and the sidebar). Guarded by `tests/ask-outranks-pr-flag.test.ts` and
   `INVARIANTS` (`askOutranksFlagViolations`).
