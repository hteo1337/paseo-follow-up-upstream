323. **The day is one message** (`the-day-is-one-message`). Today's message is one model (`buildDailyMessage`,
   `shared/daily-message.ts`) in one file (`daily-message.json`), and every surface draws it from there: the Overseer
   row's line and dot (`daySignal` into `overseerRowState`, Home and the sidebar view alike), its chat card (`dayCard`),
   the message in the Overseer panel (`DailyMessageView`, invariant 338) and `daily_message`. Its title is the date and what's in it,
   built in code ("Tue, Mar 3 · 2 asks from Slack, ACME-311 raised to Urgent"), never a concept name. An ask in Action
   items holds only when its quote appears verbatim in the message that was read, and its link is that message's own,
   never the model's (`validAsks`); its quote shows only when it says more than its title (`quoteSaysMore`), and every
   item's meta line says why it is one, from the rule that picked it (`askWhy`, `issueWhy`). **Nothing is said twice**: a workspace Needs you lists is never a main task (the
   message's Catch up covers it), no workspace is a main task twice, an issue that is an action item isn't a main task
   too, and a review asked is a main task, not a Since line; with nothing left, Your main tasks isn't drawn. The order
   is what to do first: Action items, Your main tasks, Since yesterday, The day. The row's dot is ink, never the accent
   (green means running or finished in these lists), and host-scoped (`seenAt`): opened on one device, it goes on every
   one. It goes only when the message is seen: opened on purpose (the row, the card, a phone) at once, and in Home's
   default pane only after `SEEN_DWELL_MS` on screen in a visible, focused window (`useSeenOnShow`, `appLookedAt`);
   2026-12-09, PR 4's renders: the default pane read it as Home drew, even in a background window, so no dot showed
   (`tests/day-seen-when-looked.test.ts`). The renders critique, the same day: main tasks repeated the Needs-you rows beside them. The chat card is
   appended only while the Overseer is loaded (`DayTimeline`). 2026-12-08, the Overseer day design: the Morning brief row,
   its pane and the Overseer's own row said three things about one day. Guarded by `tests/daily-message.test.ts`,
   `tests/daily-message-service.test.ts`, `tests/overseer.test.ts` and `tests/native-render.test.ts`
   ([docs/morning-brief.md](docs/morning-brief.md#the-daily-message)).
