131. **A brief waits for a loaded agent** (`a-brief-waits-for-a-loaded-agent`). Every brief timeline append, including
   the startup session flush and the inbox's sink, goes through `BriefTimeline` (`server/brief-timeline.ts`). A card
   waits when discovery has no loaded snapshot or fresh metadata no longer says loaded; neither a timeline read nor
   a resume is used to deliver it. Discovery's shared directory updates and the first plugin session handle retry
   pending cards, with no per-agent timer. A failed append stays pending for that same signal. Only the current
   brief survives a wait, and same-id edits use its latest state; one agent's appends are serialized. An immediate
   collapsed update still updates the previous row while loaded. Guarded by
   `tests/brief-timeline.test.ts`. The unchecked append predates 2.6.0-beta.1; that beta added the provider turn-end
   check path, but no evidence ties that path to the observed append failures.
