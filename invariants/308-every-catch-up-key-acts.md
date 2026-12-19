308. **Every Catch up key acts** (`every-catch-up-key-acts`). The keys sheet (S) lists only keys that do something:
   every `CATCH_UP_KEYS` action (`shared/catch-up.ts`) has a case in the screen's key handler (`client/catch-up.tsx`),
   and a case gives up only when the control it presses isn't on the card (or the host lacks dictation, which the
   sheet's `needs` already filters), never on a deck count the deck can't reach. A move that can't act is removed, not
   listed. 2026-12-07: since Catch up dealt one card per Needs-you row (2026-12-04), `groupOf(cardKey)` is that row, so
   every group held one card and Skip workspace (the card's top-right button, ⇧J, the phone's "Skip workspace · N
   cards" peek) could never act while the sheet listed ⇧J. 2.7.1 removed it; the phone's left swipe skips the card, as
   J does (`applySwipe`). Guarded by `tests/catch-up-keys.test.ts` (fails on 2.7.0-rc.0).
