337. **A word's age is its event's time** (`a-word-s-age-is-its-event-s`). Wherever a flag's word and an age are shown
   together (the status pill's "Finished 5m", an update row's word and its time in Home, the sidebar and the new view's
   index), the age is the time of the reason that word names (`flagAt`, `shared/headline.ts`: the headline's reason's own
   `at`), never the row's first flag (`needs.since`, which a re-flag keeps). So the pill agrees with the card that came
   with the same event (the brief's `at`). Needs you's order still reads how long a row has waited. 2026-12-08 (the
   update-row renders): the card under a finished turn read "Finished · now" over a pill reading "Finished 5m", because
   an earlier finish five minutes before had set `needs.since`. Guarded by `tests/word-and-age-agree.test.ts`.
