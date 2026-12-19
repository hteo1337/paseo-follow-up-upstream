175. **One age per ask** (`one-age-per-ask`). An ask is as old as the ask: a row headlined by a question (Home, the
   sidebar, Catch up's meta line) carries the question's `askedAt` (`askedAt`, `shared/home.ts`), never the flag's or the
   workspace's time, and every age counts the same whole minutes, floored (`age` in `shared/inbox.ts`, `ago` in
   `shared/attention.ts`), so "39m" and "Asked 39m ago" agree. A question's title starts with a capital wherever it is
   shown (`questionTitle`, `shared/questions.ts`: applied when asked and by `questionSchema`, so stored titles read the
   same), and where its card is narrow (a phone, a card under `NARROW_ASK_PX`) the age moves to a meta line under the
   title. 2026-11-29 polish audit (P2-3, P2-5): one Q1 read 39m, 34m and "Asked 40m ago", and its title
   "fail with card_declined retry" squeezed to three lines in the 320 panel. Guarded by `tests/one-age-per-ask.test.ts`.
