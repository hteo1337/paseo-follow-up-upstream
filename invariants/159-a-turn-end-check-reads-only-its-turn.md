159. **A turn-end check reads only its turn** (`a-turn-end-check-reads-only-its-turn`). Whatever decides a turn end
   (the sync reminder, the `needs_you` nudge, another tool's ask) reads that turn's own items, each once, on every path.
   The event path's read (`TurnTimeline.ended`, `server/turn-timeline.ts`) keeps one copy per entry, the newest read's
   (`mergeReads`: Paseo re-sends an entry whole, under its first row's seq, when a row it collapses is newer), drops
   entries tagged with another turn (`ownTurn`, the prompt always kept), and never hands one turn's read to another; the
   decision counts each call once (`turnCalls` in `shared/turn-checks.mjs`, the finished copy deciding), for
   `askedElsewhere` and "changed" alike. The Stop hook's facts are its turn's by construction (the turn marker and
   PostToolUse after it); it counts every turn as changed because it never sees a failed call (docs/hooks.md says why).
   2026-11-28 walk with a question-board plugin, an ACP agent: an ask-only turn got the sync reminder though the check
   over that turn's items returns null; the turn start had read the ask `in_progress`, the turn end read it again
   `completed`, and the unfinished copy counted as a change. Guarded by `tests/turn-end-own-items.test.ts`.
