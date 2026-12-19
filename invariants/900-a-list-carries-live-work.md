900. **A list carries live work** (`a-list-carries-live-work`). `follow.list` and the workspaces feed carry each
   workspace's live work in full, the settled items a list surface still reads, and only counts of the rest
   (`shared/lite-list.ts` `liteHistory`): a live PR's ancestors and the last PR in stack order, a settled PR a live item
   names, a merged PR whose deploy is pending or partial, a settled PR with no complete read, an uncertain PR action, a
   blocked batch nobody moved on from, a live task's question, a done task whose sent reply isn't recorded, in-progress
   messages that may still hold their tasks, the newest completed messages behind the workspace view's done repairs,
   and a submitted merge on an open PR's current head. Settled PRs, tasks and questions go out in link forms
   (`settledPrs`, `settledTasks`, `settledQuestions`) that search, "#N" links, the chip's "+N", chat question cards,
   brief resolution and the view's first frame read. A lite entry always carries `settled` (zeros included), so a reader
   tells it from an older worker's whole list: on a lite entry a question in neither list hasn't arrived yet and stays
   open; only a list without link forms can have dropped a settled one (`shared/ask-ended.ts`). The view's first frame keeps
   `settled` and `settledQuestions`, and its Needs-you count and list read them (`liteMarks`), so the rule holds there too. Every rule is time-independent, so no reader of a clock or
   window (`recentlySubmitted`, finished-this-week counts) draws differently: equality holds at +0, +10, +29 and +31 s as well
   as hours and days later. Every list surface (Home's model, search, the PR chip, the status,
   the Done gate, the live line, the row badges, Needs you, "#N" links) and the workspace view's first frame
   (invariant 180) draw the same from the lite list as from the whole one; settled history is one read away
   (`follow.get`, `follow.activity`, `follow.log` for the Activity page, per host). An older client drops the new
   fields and still draws every row, but loses what it read from settled history (Activity beyond live batches, an
   answered card's status once its question left the list, Home search for merged PRs); a newer client reads an older
   worker's whole list as before. 2026-12-16, the
   mobile readout: follow.list was ~3 MB on the live store and 82% of it was settled history the lists never drew;
   now ~1.6 MB. Guarded by `tests/list-lite.test.ts` and `tests/list-lite-client.test.ts`.
