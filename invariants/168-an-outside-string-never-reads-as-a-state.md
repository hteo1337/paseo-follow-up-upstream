168. **An outside string never reads as a state** (`an-outside-string-never-reads-as-a-state`). Every word Follow-up
   shows about another plugin's run comes from the run's plugin name, never a hard-coded "Progress", and none puts a
   state word before "in <plugin>" ("Stuck in Progress" reads as "stuck while in progress"): a stuck item is
   "Stuck · Ticket 04" with "From Progress · …" under it, Remove says "Progress still shows it open", and the
   unknown-format notice says "Follow-up stopped showing Progress runs". "Q1 answered in Progress" stays, since answered
   can't be read as a state of being in progress. A finished run is said once on a Finished row ("Finished · Progress
   run · 4 of 4 done"). Copy and Put in chat give the owner's own text (`answerTextOf`), and Home's one-time notice shows
   once per host (Display `notices_seen`, merged by `set_display`). Guarded by `tests/outside-run-ui.test.ts` (every
   string over a second plugin's name) and `tests/native-render.test.ts` (the notice and a stuck item on a phone).
