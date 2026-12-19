86. **Nobody's on it is a Needs-you item** (`nobody-s-on-it-is-needs-you`, was `raised-is-needs-you`). A Linear issue
   raised to Urgent or High that is still in the queue (`raisedNeeds`, decision Q8) and an urgent Compass ask about an
   issue (a live note on it from a source with Needs you on, at `routing.urgentStrength`, dated within
   `routing.urgentWithinWorkdays` workdays: `suggestions`, `shared/nobody.ts`) are the same thing when the issue has no
   workspace: it matters and nobody started it. They are one row kind, "Nobody's on it" (`nobodyNeeds`, one row per
   issue with every reason kept, the first drawn as the row's reason line with its source), first in Home's Needs you
   group, shaped like its rows, and counted wherever Needs you is counted (the group header, the strip, the brief line
   and the sidebar badge) from one server-side count, live on the home feed: the worker computes it from the queue and
   `compass.json` it holds and pushes it on `follow.home-feed` when a sweep, a Compass read or a Remove changes it (on
   0.15 it rides the priorities poll), and every surface reads it through `useHomeModel` (`HomeModel.raised`), never a
   read of its own. It has one Start… (New on the issue, `{why}` filled) and the two-click Remove of every Needs-you
   item (invariant 59: `follow.dismiss {issue}`, which takes the raise and every Compass ask on that issue; agents
   `dismiss_item {issue}`, or `{compass}` for one note's suggestion), and a later raise or a later note brings it back.
   A suggestion that isn't urgent never reaches Needs you: it sorts first in New's My issues with its reason. One issue
   offers one set of actions on screen: while it's in Needs you (Start…), its line in the brief's Since block keeps the
   news without New's buttons. 2026-11-23, two critiques: it was a card above the strip that Needs you didn't count,
   with a second action set in the brief; then Home read it once per mount, so the sidebar badge said 5 beside Home's
   6 and a morning raise never reached an open Home. Compass PR 4 (design §7, §16): an urgent ask from a person and a
   raise in the queue were two row kinds for one fact. 2026-11-24, its renders: on Paseo 0.15 a priorities answer whose
   Compass lines changed never set the queue (`setCompass(…) || setQueue(…)` short-circuits, `client/home-view.ts`), so
   any Compass note hid every row; one answer now sets every store it carries. Guarded by `tests/brief-since.test.ts`,
   `tests/feed-recovery.test.ts`, `tests/idle-rpc.test.ts` and `tests/compass-suggestions.test.ts`.
