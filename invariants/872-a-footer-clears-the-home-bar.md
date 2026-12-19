872. **A footer clears the home bar** (`a-footer-clears-the-home-bar`). A bar or sheet footer that touches a phone's
   bottom edge pads with `bottomInset` (`client/kit.tsx`: env() on the web, the home bar's height on iOS, the gesture
   bar's on Android), never numbers of its own, so its buttons never sit inside the home-bar inset. 2026-12-15, the
   phone renders of the dictation boxes with safe areas emulated: Dispatch's footer padded 34 px on iOS and 16 px
   everywhere else, so on the web at phone width 'Plan as artifact' and More sat inside the 34 px inset. Guarded by
   `tests/mobile.test.ts` (no client file but `client/kit.tsx` hard-codes a bottom inset; Dispatch's footer uses
   `bottomInset`).
