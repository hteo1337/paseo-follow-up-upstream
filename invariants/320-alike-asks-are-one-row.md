320. **Alike asks are one row** (`alike-asks-are-one-row`). Needs you lists what the developer has to act on, once per
   decision. Items of one kind that take the same action on the same target fold into one `group` row where the first
   of them stood ("Add alice and bob as reviewers on 18 PRs"), with one action that does all of them (each member's own
   request, the same path as its row's button; an agent passes the PRs to `add_reviewers`) and a "Show the 18 PRs"
   expand listing each member, still actionable and dismissable alone. Which kinds group, by what key (kind + action +
   target), is one table, `GROUPS` (`shared/needs-group.ts`): today only reviewers rows naming the same people; every
   kind left out says why there (a stack's Merge is already one row, a batch's Send is one per workspace, a question is
   its own decision). Items that wait on someone else (`WAITING_KINDS`: a person item, waiting on a reviewer or another
   person) aren't the developer's to act on now: they leave Needs you and every count, and the surfaces that list a
   workspace's Needs you (the panel, Home's detail pane, the new view) end it with one quiet line, "3 waiting on
   others" (`waitingOnOthers`), that opens to those rows. `needsYou` returns the grouped list, so every count (Home, the
   sidebar view, Catch up's deck, which deals one card per group, the panel, the new view, the pill, the phone) reads one
   source; `allNeeds` stays ungrouped for Dismiss and Undo, a group's x removes each member with one Undo, and the
   status invariants check the items one by one (`liveNeedItems`). 2026-12-08, the developer: one workspace read "Needs
   you 24" for one merge, three rows waiting on reviewers and 18 "Add reviewers to #N" rows naming the same two people.
   Guarded by `tests/alike-asks-are-one-row.test.ts` and `tests/reviewers-click.test.ts`.
