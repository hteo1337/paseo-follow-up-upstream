317. **A send that waits on you has its Send** (`a-send-that-waits-on-you-has-its-send`). A send Auto-send won't make
   (an agent the developer hasn't messaged lately, Auto-send off, the backlog of invariant 203) is a Needs-you item only
   (`sending-never-waits-on-you`), so the Messages strip leaves its Send to Needs you, and every surface that shows that
   item offers it. One decision says which send that is (`sendAsk`, `shared/attention.ts`: the send item with no
   blocker), and one path sends it (`useSendBatch`, `client/send-control.tsx`, `follow.send`, saying what happened in
   `sendOutcome`'s words). A row offers it as its Send chip (`rowChips` `send`): Home, the sidebar view, phones and the
   new view's index (`needChips`); a card or page draws `SendButton`: NeedsYouList (Home's pane, Catch up, the panel)
   and the new view's page for the item. A blocked send names its blocker and draws no chip, never a Send the server
   refuses (invariant 8). A new surface that draws a send item uses one of the two or names why it draws no Send.
   2026-12-08, the developer on the new view with Auto-send on: "I have no place to do anything"; the index said "Send 2
   repairs", and its page said why it waited and listed each repair Queued, with no Send anywhere: the strip hid it for
   Needs you, and the new view drew only the strip. Guarded by `tests/send-waits-on-you.test.ts` (each surface: Home's
   and the sidebar's rows on every sort, the index's chip, the page rendered and pressed, a scan of every client file
   that draws a send item).
