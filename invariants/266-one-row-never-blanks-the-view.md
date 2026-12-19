266. **One row never blanks the view** (`one-row-never-blanks-the-view`). The new workspace view
   (`client/view-r.tsx`) draws each index row, section, the dock and the side panel's lists inside `CardBoundary` with
   `drop` (`client/card-boundary.tsx`): one that throws while drawing is left out, logged, and the rest draws. Building
   the index rows goes one part at a time (Needs you, agents, pull requests, tasks) through `orLogged`, so one bad
   item drops its part's rows only; the reader shows "This card couldn't be shown" with Back on a narrow screen; the
   header and the whole view sit inside `guard` in `client/panel.tsx`, and the header's Needs-you count is made through
   `orLogged`. 2026-12-05, the developer on 2.7.0-beta.8 in the phone app: after answering a question the Follow-up tab
   showed only Paseo's "Plugin failed: Cannot read property 'length' of undefined", since the new view had no boundary
   of its own. Every part a boundary leaves out is reported to the daemon, fire and forget (`client/drop-report.ts`,
   `follow.client-drop`), into `client-drops.jsonl` (`server/client-drops.ts`, the last 200): part, section, error,
   first stack lines, version, platform; never a title or other text the developer or an agent wrote. The card and
   `shownBrief` read a brief through `wholeBrief` (`shared/brief.ts`), so one that arrives without `facts`, `links`,
   `decisions` or `moves` (the answered decision brief that threw on the phone) draws them as empty. Guarded by
   `tests/one-row-never-blanks.test.ts` and `tests/brief-missing-lists.test.ts`; renders: `scripts/screenshots.mjs --only phone-answer`.
