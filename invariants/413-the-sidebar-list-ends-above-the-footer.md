413. **The sidebar list ends above the footer** (`the-sidebar-list-ends-above-the-footer`). The sidebar view's list ends
   inside its frame, so its last row sits above whatever Paseo draws at the sidebar's bottom (its footer, plugin rows in
   it) on a phone and in the panel. `FrameGuard` (`client/sidebar-view.tsx`) floors only a collapsed frame (under
   `FRAME_MIN`), and a floor lasts only while the frame is exactly the floored height (an indefinite parent holding the
   list, `frameFloor` in `shared/sidebar-hosts.ts`); any other frame with room gets its flex share back. 2026-12-11, the
   developer on a phone (2.8.0-beta.7): the last rows showed through Paseo's footer and a plugin's meter row. Since
   2.8.0-beta.2 a frame that measured short for one layout (the drawer's first layout, the keyboard up) kept the floor,
   the window's height less the list's top, for good: the real frame, the window less the footer, is always shorter
   than the floor, and the rule read every shorter frame as one that grew to hold it. Paseo 0.21+ floats its phone
   sidebar's controls over the view's bottom and gives a plugin view no inset, so on a phone the list always leaves
   `PHONE_END_ROOM` after its last item (Paseo's own list's clearance) and the Undo bar sits above `PHONE_BAR_TOP`; on an
   older app it is only blank room at the scroll's end. Paseo 0.21.2+ (#13046) bounds the view above those controls itself,
   so the room doubled it (2026-12-16, a 390×844 render: the last row ended 108 px above the bound). Whether a host bounds
   the view is read from the frame, never a version (`phoneEnd`, `FrameGuard`'s `onBelow`): a frame that stops at least
   the controls' height above the window's bottom gets `PHONE_BOUNDED_END_ROOM` and the Undo bar at the view's bottom; a
   frame that runs under the controls (0.21.0, 0.21.1), or one not measured yet, keeps `PHONE_END_ROOM`. Guarded by
   `tests/sidebar-ends-above-footer.test.ts` and `scripts/screenshots.mjs --only sidebar-overlap` (a short window for a
   moment, then the real one, at 390×844 and in the 960 panel; the last row's bottom against Paseo's footer).
