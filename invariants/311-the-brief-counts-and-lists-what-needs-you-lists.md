311. **The brief counts and lists what Needs you lists** (`the-brief-counts-and-lists-what-needs-you-lists`). The one
   Needs-you count takes Home-level rows with no workspace (another plugin's ask, an agent's request for approval, an
   issue nobody's on; `raisedLeads`, in the order they head the group), so it is never zero while Needs you lists one,
   and the worker's model for the daily message counts them the same way (`buildHome` with `raised`). The Overseer
   panel never says "Nothing needs you"; its Catch up says the deck's number, the same as the phone's Catch up button
   (Catch up deals workspace asks; a Home-level row's buttons are on its row in Needs you). 2026-12-07, renders of an
   agent's approval request: the strip read "1 Needs you" and listed the row while the brief pane said "Nothing needs
   you.", since its headline read workspace rows only. The pane, its headline (`briefPane`) and its Needs you today
   list went in 2.8.0 (invariant 338). Guarded by `tests/brief-counts-raised.test.ts`.
