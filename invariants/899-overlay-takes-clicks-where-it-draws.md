899. **An overlay takes clicks everywhere it draws** (`overlay-takes-clicks-where-it-draws`). On the web every React
   Native view is its own stacking context (position relative, z-index 0), so something drawn past its section's edge
   paints over the sections after it while the later section still wins the click there. A section that holds such
   an overlay is a `Raisable` (`client/raise-over.tsx`); the overlay calls `useRaiseWhile(out)`, and while it's out
   its section rises over the ones after it, and so does every `Raisable` around it (the panel's column slot does the
   same through `RaiseSlot`, invariant 188's `/` list). A PR's reading column, Description and Conversation are
   Raisables, and the floating Comment button over selected text raises its section. 2026-12-16: at desktop the
   Comment button couldn't be clicked where it overlapped Conversation's header. Guarded by
   `tests/overlay-raises-its-section.test.ts`.
