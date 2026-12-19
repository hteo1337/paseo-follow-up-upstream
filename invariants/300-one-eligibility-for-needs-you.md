300. **One eligibility for Needs you** (`one-eligibility-for-needs-you`). What a workspace asks of the developer is one
   rule, `eligibleNeeds` (`shared/attention.ts`): its open items less its own Later (`activeNeeds`) and less what an
   agent's Later put off (the main agent's row carries the workspace's items, so they wait with it, except a question
   asked after that Later; another root agent's Later puts off the questions its brief links). Home, the sidebar and both
   Catch up decks (the client's and the worker's `catch_up_deck`, through `needsSource`, `shared/catch-up.ts`) read it:
   no other row covers a workspace that still asks something (a Working, Later or contributor row), only the workspace's
   own row or its main agent's deals its items, and a brief that links an open question, put off or not, is never a card
   of its own. A question another root agent's live Needs-you row links in its brief (and the main agent's doesn't) is
   that row's (`carriedQuestions`, `workspaceNeeds`): it shows and is dealt there once, never also on the workspace's
   row. The worker decides what the screen can't: a brief resolves once no stored question it links is open (an id
   the workspace never stored doesn't hold it, `briefQuestionsEvent`), and a brief pick on a question its store has
   answered or removed is refused and sends nothing (`settledQuestions`), whatever the screen's bounded history
   (`HISTORY_KEPT`) held. The workspace view still lists every open item. 2026-12-07 (#570): a contributor's Later hid a
   question while the main agent worked, a put-off question was dealt through a linked brief, and a removed question's
   old options came back once 30 newer questions cut it from the screen. Guarded by `tests/needs-you-eligibility.test.ts`.
