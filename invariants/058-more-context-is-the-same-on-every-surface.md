58. **More context is the same on every surface that answers a question** (`more-context-is-the-same-on-every-surface`).
   Wherever a question is answered (Catch up's card, the panel's Needs you card, Home's detail pane, the question dialog,
   the pill, phones), More context is one component (`client/more-context.tsx`: Catch up's `MorePanel` in its sheet,
   `MoveResult`, and `ContextAnswer`), with Catch up's words ("I don't get it" first, then your own words), one request
   (`follow.context-ask`, which `ask_context` also makes) and one recipient (invariant 48). Outside Catch up it is a quiet
   link on the question card, never a new top-level button or key. One question is one card wherever it is asked from:
   every reader matches asks through `sameCard` (`shared/catch-up.ts`), so an ask from the panel shows in Catch up and on
   Home and dedupes there, and the other way round; the client reads one store, kept current by the home feed. 2026-11-18,
   Tom: "I want the option to add context to questions outside of catch up too". Guarded by
   `tests/more-context-everywhere.test.ts`.
