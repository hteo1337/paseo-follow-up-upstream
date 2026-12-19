957. **A ranker reply is kept item by item** (`ranker-reply-kept-item-by-item`). One bad item or a slightly broken
   reply never fails a whole AI priority run. `parseJsonReply` (server/ai-jobs.ts) repairs almost-JSON before giving
   up (`repairJson`: a stray closer is dropped, a trailing comma is dropped, a reply cut off mid-item keeps its whole
   items; braces inside strings are text). `rankReplySchema` (shared/ranker.ts) keeps every ranked item with a
   workspace id and a score (a number, or a number written as text, held to 0–100) and drops the rest, counting them
   in `invalid`, which the ranker logs; the reasons retry's reply is kept the same way. A reply that is still not
   JSON, or whose every item was bad, is asked exactly once more (`rank-retry`), and a second failure fails the run
   with both calls counted. 2026-12-16: the model comparison found 6 of 60 Sonnet replies failing on one extra `}`,
   and the live usage record showed 4 failed rank runs the same way; the coordinator asked for "lenient JSON repair,
   plus one retry on invalid JSON" and that "one bad item or reply can't fail the whole rank run. Keep the valid
   items, drop or flag only the bad ones." Guarded by tests/ranker.test.ts ("ranker reply: …", "asked once more").
