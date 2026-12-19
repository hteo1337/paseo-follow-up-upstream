155. **Nothing hides past the edge** (`nothing-hides-past-the-edge`). A row of chips that doesn't fit its width wraps
   onto its own lines on every device; no client view scrolls sideways, where what lies past the edge is cut with
   nothing saying more is there (`tests/strip-wraps.test.ts` sweeps the client for a sideways `ScrollView` or
   `FlatList`; one is allowed only with a visible sign of more, named with why: a card's wide table and the sidebar's
   phone status badges, each with an edge fade, invariant 144). Home's phone status strip
   (`StatusStrip`, `client/home-chrome.tsx`) and the pill's Later choices (`client/pill.tsx`) wrap. This widens invariant
   8's no-overflow rule, which only checked the page: a strip that scrolls inside the page never overflows it.
   2026-11-28, the search-wrap renders of 2.6.0-beta.5: Home's phone strip ran off the right edge ("4 W" at 360 wide
   with a large font, "1 Qui" at 390), a sideways scroller with its indicator hidden. Guarded by
   `tests/strip-wraps.test.ts` (the real `StatusStrip` under the native stand-in) and `scripts/screenshots.mjs --only
   strip-wrap` (Home on a phone at 360 and 390, normal and large font, light and dark: every strip chip inside the
   viewport; writes `strip-wrap.json`).
