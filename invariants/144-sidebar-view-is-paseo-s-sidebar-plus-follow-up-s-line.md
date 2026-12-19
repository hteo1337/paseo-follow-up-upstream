144. **The sidebar view is Paseo's sidebar plus Follow-up's line** (`sidebar-view-is-paseo-s-sidebar-plus-follow-up-s-line`).
   Home and the sidebar view arrange their rows with one model (`arrangeHome`, `shared/home-arrange.ts`) from one
   host-scoped Display field (`home_view`), set from one Display menu (`DisplayMenu`) or `set_display`: Grouping, Sort,
   Title, Show, the Project and Labels filters and Show background. Pins are Paseo's own (`pinnedAt`, written with
   `setPinned` from the row menu or `pin_workspace`), never a second list: pinned rows leave their group for Pinned,
   newest first, and still count in it. A host whose workspaces carry no `pinnedAt` (Paseo before 0.17) draws no
   Pinned section and no pin items. A sidebar row is three lines at most: title and time, Follow-up's line on one
   line cut with "…", then Paseo's meta line. Its status badges (under the filter bar, above Pinned) are Home's strip's
   one-group filter, never a second one, and count what that filter lists (`arrangedCounts`: Display's filters kept,
   pinned rows in their group). 2026-11-29, the developer: "show a small row above the Pinned workspaces, below the
   filter bar, of small badges for each status". On a phone the badges are one row (Needs you first, the list's order,
   zero counts hidden as before) that scrolls sideways under an edge fade on each side with more (`EdgeFade`,
   `client/kit.tsx`; on web a mask, since the drawer's ground is no theme colour), with 4 px gaps and 8 px side padding,
   each a 24 pill in a 44 touch box grown vertically only, so adjacent targets never overlap; the filter draws 40 tall in its 44 target (`FILTER_BOX`) and the
   bar's padding is 4, so the first workspace row sits 56 px higher. The desktop sidebar still wraps. 2026-12-06, the
   developer on beta.24's phone: the badges wrapped to two rows with a big gap, "vertical space is very important… make
   them fit in one row". Guarded by `tests/home-arrange.test.ts`, `tests/status-badges.test.ts` and
   `scripts/screenshots.mjs --only phone-sidebar`.
