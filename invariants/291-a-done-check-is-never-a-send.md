291. **A Done check is never a send** (`a-done-check-is-never-a-send`). The Done check is its own Needs-you kind,
   `finish` (`shared/attention.ts`), never a `send` with a flag: every surface (the new view's index row and reader,
   Home, the sidebar, the badge, the pill, Catch up, the row menu, `workspace_status`, `inbox_list`) words it "Ready to
   finish" with Ask to finish, and counts it once, never as "Send N tasks". A row's words come from one place,
   `needWords` (`shared/view-r.ts`): a send's reader line is the item's own reason (its blocker first), never a line the
   surface makes up, and no Needs-you row says "auto" (a row there waits on the developer, so nothing sends it on its
   own). A row that waits on a closed main agent (`mainClosedSince`) says so and what its button does: Send or Ask to
   finish opens the agent again (`MAIN_CLOSED_SEND`, `MAIN_CLOSED_FINISH`, `shared/send-decision.ts`); archiving stays
   the developer's own action. "Closed" has one read, `mainClosed` (`shared/main-closed.ts`): the Agents section says
   "closed" (or "main agent closed" beside contributors), never "1 idle", and the main agent's own line
   (`agentFacts`, `shared/now.ts`) is Closed unless it runs again. 2026-12-06 (2.7.0-beta.19): a finished workspace, its main agent closed for an hour,
   showed "Send 1 task · auto" in the new view, and its reader said "Auto-send is on: it goes when the main agent is
   idle." with no task and no button: the new view read the item's kind and not its `finish` flag, the Messages card
   (rightly) left the Done check out, and the Done check never auto-sends. Guarded by
   `tests/done-check-never-a-send.test.ts` and `INVARIANTS` (`done-check-waits-on-you`).
