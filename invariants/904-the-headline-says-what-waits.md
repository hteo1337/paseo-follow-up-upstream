904. **The headline says what waits** (`the-headline-says-what-waits`). Today's headline keeps its news and, when
   anything waits on the developer, ends with the pill's number in the badge's own words: "Nothing new since yesterday
   · 3 need you", "2 PRs merged, a review asked of you · 1 needs you"; at 0 it adds nothing. The number is
   `homeCounts(...).needs` as the pill and the sidebar badge read it (`useHomeCounts`, every host's, invariants 249 and
   402: raised issues count, a backlog is one line), and the words are `app.live.sidebarNeed`. One pure function joins
   them (`withNeeds`, `shared/daily-message.ts`), at the moment the words are drawn or returned, never into the stored
   message, which a count would leave stale: the Assistant panel's headline, the Assistant row's line (Home, the sidebar
   view, the Assistant's side panel), today's chat card (an older day's card keeps its words), and `daily_message`
   called by an agent (`liveDay` over the worker's `needsNow`, the arrangement `useHomeCounts` uses). 2026-12-16, #884:
   the chat showed "Ready for review, nobody asked yet · 8 pull requests" beside a headline reading "Nothing new since
   yesterday". Guarded by `tests/headline-needs.test.ts`.
