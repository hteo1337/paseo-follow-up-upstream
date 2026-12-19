6. **Nothing irreversible on its own.**
   - Follow-up never merges, turns on merge-when-ready, requests reviewers or archives by itself (invariant 87). The developer's
     Merge is one click that names its whole scope first and merges exactly that at the heads it showed
     (`a-click-on-merge-merges`, `shared/merge-click.ts`). Add reviewers on a row that names its people asks them in one
     click, each row with its own pending state, and a clicked row holds its place (`a-click-on-add-reviewers-asks`,
     `shared/reviewers-click.ts`, `shared/keep-in-place.ts`); agent tools still dry-run, then run with `confirm: true`.
   - Completion checks never auto-send.
   - Answers go out only on the developer's Send.
