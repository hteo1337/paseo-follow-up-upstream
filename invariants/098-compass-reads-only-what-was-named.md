98. **Compass reads only what was named** (`compass-reads-only-what-was-named`). Follow-up reads a place for Compass
   only when a source names it: the developer's, or an agent's confirmed `set_compass` with a place from `compass_find`
   (the chat tool's own ids, never a name in code). It reads through `SourceDirectory.call` (`tool-read`, invariant 81),
   finds the tool by shape (the chat recipe's `history` role, the doc recipe's read, the calendar recipe's events,
   invariant 82), and reads by cursor in time order, never a relevance search for "since": the history read newest
   page first, else the message search sorted by time, one day at a time, said on the place. Only the source's people
   reach the model; the developer's replies come along as context and never become a note; anyone else in the place is
   dropped first. A source of everyone in a place (decision R1) reads at most the newest 40 messages a read in one
   extraction, says what it skipped, and never runs the day's extractions down. A doc is compared by hash and only its
   new blocks reach the model; a tracker or a calendar place is read by rule with no model (its notes quote the item's
   own fields), from the queue's own snapshot, Follow-up's own GitHub read (at most hourly, except Read now) or the
   calendar tool. A read that fails keeps the cursor, so a missed read is never "nothing said". It reads once a
   workday after the sweep time, on Read now and over the last week when a place is added (invariant 78); a read
   someone asked for that arrives while another runs waits and runs after it, never joins it (2026-11-24, Compass PR
   5's config tests: a source added during another's first read joined that read, which read only the other source, so
   the new place waited for the next morning). 2026-11-23, the developer: priorities come from a product lead's DM, so
   Follow-up ranked work without what decided it. Guarded by `tests/compass-read.test.ts` and
   `tests/compass-configs.test.ts`.
