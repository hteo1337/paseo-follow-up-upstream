883. **A gesture window times with a monotonic clock** (`a-gesture-window-times-with-a-monotonic-clock`). Every
   sub-second "within N ms" window the client keeps around a press or a pointer (invariant 489's "moved under the
   pointer" and "pressed on this row", the row menu's same gesture and its sheet's release tail, the fresh chips, the sidebar's modified press) is
   timed with `gestureNow()` (`client/gesture-clock.ts`, `performance.now`), never with `Date.now()`, so a frozen or
   stepped wall clock can't hold a window open. A web pointer check is a DOM listener attached through a ref
   (`pointerDownRef`), never a capture-phase handler prop, which react-native-web drops. 2026-12-16: under the
   harness's fixed clock every row button and checkbox on the Pull requests page was refused for good ("The list just
   changed under the pointer"), and the guard's pointerdown check had never run. Guarded by
   `tests/gesture-clock.test.ts`.
