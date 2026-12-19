92. **New never switches the project silently** (`new-never-switches-the-project-silently`). Every project New picks
   comes with how and why (`resolveWhere`: the pick, the link's repository, the live workspace, the team's rule, learned,
   last used as a guess, the only one), and a guess is drawn as one. When none of those holds, New asks ("Which
   project?") and saves the answer as the team's rule; a rule naming a project that is gone asks again. The answer
   doesn't change behind the developer's back: learned counts a workspace from what its own record names, not once a
   background loop confirms it (`learnedTeams`). Rows say "→ which project?" muted; the amber ask is said once (the
   preview's card, or the phone's dock on the list screen), and the action bar doesn't repeat it; a project picked
   there shows on the selected row at once.
   Guarded by `tests/dispatch-core.test.ts`, `tests/new-view.test.ts` and `tests/new-dialog.test.ts`.
