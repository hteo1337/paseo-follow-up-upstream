927. **The Pull requests page offers what the panels offer** (`pr-page-offers-what-the-panels-offer`). Whatever the
   workspace panel offers for one PR, the Pull requests pane offers too, from the same component and the same action,
   never a copy, and every one of them is an agent's action as well. One reviewer picker (`ReviewerPicker`) on the
   page's Reviewers and the panel's PR sheet, starting with the same people (`pickerStart`: the saved list, else whom
   Follow-up suggests, the row's `reviewerPreset` on the page and `askedFor` on the sheet, the rule
   `follow.request-reviewers` asks by). The pane's head carries the row's ⋯ menu (`prRowMenu`, invariant 371), on a
   phone too. The pane's waiting line names the owning workspace's ask about this PR when it has one (`waitingFor` with
   the PR's key). What is the workspace's rather than one PR's (tasks, questions, summary, the send queue) stays in the
   workspace view, one press away through Open workspace. 2026-12-16, the developer: "Make sure the Pull Request page
   displays the stuff available in the follow-up panels, like the "Add Reviewers" and stuff like that, make sure it's
   all integrated in the best way it can." Guarded by `tests/pr-page-parity.test.ts`.
