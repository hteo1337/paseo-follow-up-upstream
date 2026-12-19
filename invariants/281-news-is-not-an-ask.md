281. **News is not an ask** (`news-is-not-an-ask`). Needs you holds only what the developer has to move, and only it
   counts: the sidebar badge, Home's brief line, the panel header, the workspace view's Needs-you number. A turn the
   developer started that ended (including one the agent declared done with `needs_you kind=done`), a PR that merged
   or closed, and an unread answer to the developer's own question are **Updates**: a status group under Needs you
   (its strip chip and badge show a muted number that never counts toward a badge), 3 shown then "N more", one Read
   per row and Read all on its header. Read is the inbox's sign-off (agent tool `read`, `sign_off` its alias for one
   release) or an answer's Read (invariant 318); Sign off is gone from every surface, and a question's chip that opens the card reads
   Open. A failed turn stays an error in Needs you; an agent's own follow-up turns never raise an update. News is an
   update only while its workspace holds no live Needs-you item (`isNewsOnly`, `shared/headline.ts`): another plugin's
   row about the workspace (invariant 262) keeps it in Needs you on Home, the sidebar, Catch up and the view alike.
   The view's reader walks the asks only (`readerAsks`) and counts an update apart (`readerPlace`, "Updates · 1 of 1").
   Read and Read & next show only where news is all there is (`rowChips` `liveItems`, `paneButtons` `news`): beside a
   live item they would clear nothing the row shows, so the row opens on a press and the item's own button acts.
   2026-12-06 (Updates decision, direction A): 18 Needs you on a busy day, 12 of them news settled one Sign off at a
   time, and a declared Done showed nowhere because Paseo keeps no inbox record for it. Guarded by
   `tests/home.test.ts`, `tests/inbox.test.ts`, `tests/compaction-turn.test.ts`, `tests/list-keys.test.ts` and
   `tests/view-r.test.ts`.
