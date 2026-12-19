197. **The brief is one model** (`the-brief-is-one-model`). Since 2.8.0 no screen draws the brief and nothing answers
   `follow.daily-brief`: the Overseer panel (invariant 338) and its daily message (invariant 323) replaced Home's brief
   pane, and `daily_brief` is an alias of `daily_message` (`follow.daily-message`). What stays is the day line
   (`dayLine`, `shared/daily-brief.ts`), which the message draws with no headline of its own (the message's headline is
   its one title, invariant 339): pure, over the meetings the ranker's morning read already fetched and kept in
   `ranker.json` (`calendar`, today's only), so it reads no calendar of its own and has no timer (the-brief-has-one-timer). No calendar read today means no day line, never an empty one.
   2026-12-01, the developer: "Better daily brief, with what I need to do today ... more like the daily brief schedule
   I had, connected well to all the other related follow-up features". Guarded by `tests/daily-brief.test.ts`.
