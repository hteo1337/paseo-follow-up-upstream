287. **A control shown on hover stays while the pointer or focus is on it** (`a-hover-control-stays-under-the-pointer`).
   A control drawn only on hover (a resource row's …, a toast held while hovered, the agent peek) reveals through
   `useHoverWithin` or `hoverWithinProps` (`client/hover-within.ts`) on a View that holds both the row and the control,
   never through a Pressable's own `onHoverIn`/`onHoverOut`: React Native Web's Pressable hover is contained, so the
   pointer entering a Pressable inside or over the hovered one runs the outer one's `onHoverOut`. A resource row's
   press opens the resource; its one … (Details, Copy link, Pin or Unpin, `ROW_ACTIONS` `resource_*`) shows on hover or
   focus, always on touch, and right-click and long-press open the same menu. 2026-12-06, the developer on a resource
   row's Unpin: "when I put my mouse on it it disappears"; the same fault let a toast run out under its Undo and started
   the peek closing over its own buttons. Guarded by `tests/hover-reveal.test.ts` (every Pressable `onHoverOut` left in
   the client is listed with why nothing it takes away can be under the pointer) and `tests/view-r-tab.test.ts`.
