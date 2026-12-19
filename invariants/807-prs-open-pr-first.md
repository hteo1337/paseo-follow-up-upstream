807. **The open PR comes first** (`prs-open-pr-first`). Opening a PR on the Pull requests page (a row, a PR link, a deep
   link, the phone's PR screen) draws that PR from its own `follow.pr-detail` read and never waits on the list's read:
   on desktop it stands in the split's pane at once while the list's side shows its skeleton and fills in when the list
   lands; a PR the list doesn't hold reads itself there (`LinkedPane`, invariant 462). What any surface already read
   draws first: `useDescription` shows the PR's newest kept read under any head (`keptDetail`: the hover preview's, a
   link's, an older head's) while its own key reads, and the worker keeps a link's read under the row's own update time,
   so the list's pane reuses it with no second GitHub request. Before the list's first read, that read's row is built
   with the host's gh accounts as its logins (`logins` on the read), and the read's row carries its tracked workspace (a
   local lookup, as the list's rows), so the pane's head is the list's and doesn't change when the list lands. Loading shapes are the real ones' sizes (`client/prs-skeleton.tsx`:
   the sections column, cards and rows, the pane's head and description), shown only after `SKELETON_DELAY_MS` and
   breathing through `Skeleton` (still under reduced motion). A failed read says so with Retry, never an endless
   skeleton; the forge button takes the actions row's place after `FALLBACK_MS` or at once on a failure. 2026-12-15,
   the developer: "when I open a PR page, it can load the PR itself before the left side (the list section) is loaded,
   make it nice and with loading skeletons". Guarded by `tests/prs-open-pr-first.test.ts`.
