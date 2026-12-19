178. **An answer in flight reads as a state** (`an-answer-in-flight-reads-as-a-state`). Activity's answer row says
   "Answered: <answer> · took 18m" only once the answer reached the agent; before that it is "<state> · <answer>"
   ("Sending · Something else · \"use a cron\""): the state as a word, no "…:" and no "took", since nothing finished.
   2026-11-29: an answer still sending read 'Sending…: Something else · "…" · took 18m'. Guarded by
   `tests/home-rows-say-once.test.ts`.
