395. **Add reviewers is one click everywhere on the Pull requests page** (`add-reviewers-is-one-click-everywhere`).
   A row that can take Add reviewers knows whom its click asks before it is pressed (`reviewerPreset`,
   `shared/reviewer-preset.ts`: the repository's saved list, the default list, then whoever was last asked on that
   repository, from the page's own PRs or Follow-up's record of a request) and says it with where they came from; with
   nobody to suggest the button is Pick reviewers… and opens the picker, never a click that fails. A selection (the
   batch bar's Add reviewers N) and the whole No reviewers yet card (Add reviewers to all N) ask each PR its own people
   in one click, with one Undo; `pr_batch` add_reviewers without reviewers asks the same people and `pr_inbox` shows
   them (`addReviewers`). The worker's read carries the lists it asks from, so the words and the click never differ.
   Home asks the same people: one record of who was last asked per repository (`askedFor`, `mergeAsked` in
   `shared/reviewers.ts`) feeds Needs you's ask, the brief, `reviewersScope` and `follow.request-reviewers`, and the
   page's Add reviewers follows who may request reviews (`canRequest`: Triage and up), never merge rights.
   2026-12-10, the developer: "for PRs with no reviewers assigned, make sure I can add (and bulk add) reviewers in one
   click"; the row's click sent no names and failed on every repository without a saved list. Guarded by
   `tests/reviewer-preset.test.ts`, `tests/reviewers-home-preset.test.ts` and `tests/pr-inbox-server.test.ts`.
