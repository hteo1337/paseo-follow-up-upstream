871. **A page batch replies once queued** (`a-page-batch-replies-once-queued`). An action the Pull requests page runs
   on PRs never waits on GitHub's writes for its reply: the page sends `follow.pr-batch` with `ack: true`, the worker
   plans it, marks every PR it runs `running` with the batch's id, replies, and runs the writes after the reply, one
   batch after another (`PrInbox.batches`). Each outcome keeps whom an add asked (`reviewers`), and the page reads again
   while any outcome runs (`prsRefetchMs`) and settles the batch, its rows and its Undo toast, from those outcomes
   (`batchResults`, `shared/pr-undo.ts`), so a slow forge or a loaded host never turns a write that happened into a row
   that says it didn't. The reply's `running` goes into the page's read at once (`queuedOutcomes`), so a read or a
   local edit without it never settles the batch; a running outcome never expires while it runs; and the worker's stop
   closes the queue (`PrInbox.close` from `stopWorker`): the PR being written finishes, and every PR that didn't start
   reads failed, "Follow-up stopped before this ran, so nothing was sent" (`STOPPED_BEFORE`), never dropped in
   silence. Every PR a batch plans ends in a settled outcome: a stacked PR skipped because one below it failed reads
   failed, and anything the loop didn't reach is swept to failed at the batch's end, never left running. Each reply and
   each read carry the worker's `boot`; a queued batch read by a worker with another boot (a restart, a kill, a write
   still held past the stop's deadline) settles every PR it didn't answer as uncertain, "Follow-up restarted before
   GitHub answered" (`RESTARTED_BEFORE_ANSWER`), and the page keeps that on the row as unconfirmed with its Check,
   never clearing it. A same-boot read without the batch (a refresh from before it) waits, up to `QUEUED_KEEP_MS`.
   A PR a later batch took over settles as uncertain, with no Undo for it, and an earlier batch never writes over the
   later one's outcome (`PrInbox.claims`). An agent's `pr_batch`
   passes no `ack` and still gets the answers. 2026-12-15 (the Assistant cards renders, machine load ~30): Add reviewers
   to all 8 at ~3.5 s per PR ran past the plugin RPC timeout; every row read "Not requested: Plugin RPC timed out"
   while the worker asked them all. Guarded by `tests/pr-batch-ack.test.ts` (the reply before GitHub answers, the
   outcomes and the Undo they give, an agent's wait, a later batch, the stop, the expiry, the seeded read, the skip, a held write past the stop, a restart, a stale read, the takeover, an earlier batch's outcome in an older read, and every client call passing `ack`; `tests/pr-batch-ack-row.test.ts` draws the row after a held write and a restart: unconfirmed, with Check; `tests/pr-batch-ack-page.test.ts` renders the whole page with stubbed `follow.pr-batch` and `follow.pr-inbox` and drives its own settle: a restart's read keeps the row unconfirmed with Check, never cleared, no Retry; a same-boot read without the batch waits; an earlier batch's outcome takes nothing over).
