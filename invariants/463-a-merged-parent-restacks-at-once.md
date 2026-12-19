463. **A merged parent restacks at once, and a held send says since when** (`a-merged-parent-restacks-at-once`,
   `a-held-send-says-since-when`). A restack (the PR's own parent merged) goes out once its settle minute passes and the
   main agent is free: Auto-send's hourly pace (invariant 203) and the turns at once (invariant 133) count it but never
   hold it (`paceExempt`, `shared/send-decision.ts`; the engine sets no `paced` or `limit` for it), because the
   developer's merge started it, like a click, and the rest of the stack can't merge until it's done. Later merges fold
   into the one queued message (its settle clock stays at the first), so a cascade of merges is one restack message
   naming the newest parent. A stack stays read for merges after an agent's `wait_for_checks` ends: an open, settled
   parent is read every `POLL_IDLE_MS` without a watch. Any message queued to go out on its own that is past its settle
   minute and still waits, for any reason, says what, since when and why: Home's Sending row and the agent tools
   (`Sending.since`, "1 repair waiting since 16:09 · why"), the PR row in the stack ladder ("Restack waiting since
   16:09 · why", `QueuedFix.since`, `queuedWords`) and Paseo's sidebar row (the Waiting badge, `waitingBadge`,
   `shared/row-badges.ts`: muted while it waits only for the main agent's own turn, amber otherwise, the why in its
   tooltip). Never a silent hold. 2026-12-14 live: a 5-PR stack's restack sat queued 18 minutes with the main agent
   idle and Auto-send on, behind the hour's pace (seven Auto-sends in the hour before), and nothing on the PR row or
   the sidebar said so. Guarded by `tests/restack-at-once.test.ts`, `tests/status-invariants.test.ts` and `INVARIANTS`;
   renders: `scripts/screenshots.mjs --only restack-waiting`.
