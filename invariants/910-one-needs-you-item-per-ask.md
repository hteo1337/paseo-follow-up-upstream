910. **One Needs-you item per ask** (`one-needs-you-item-per-ask`). Every ask is its own item with its own move, on every
   surface (`shared/one-ask.ts`):
   - **A card shows only its own fields.** A question card (the panel's block, the new view's reader, Home's pane, the
     pill, Catch up) draws the question alone: a `needs_you` that names it adds nothing to it (`needsYouBlock`'s
     question cards carry no brief). A decision `needs_you` writes keeps the call's `context` as that question's own
     background. Only Follow-up's own PR brief rides on the Send or reviewers row it folds into (`carriesBriefWords`).
   - **One ask per `needs_you`.** An `ask` that joins several ("A; B", "A + B", "A, then B", "1) … 2) …") is refused
     with the fix (`joinedAsks`, `joinedAskError`): each other thing the developer must do is its own task
     (`update_obligation status=blocked need=action`) or open question, never a list in one call. `context` beside
     `questions` is refused; a call folded into cards the server found drops its context and says so (`note`).
   - **A list of asks is a list of rows.** No surface joins asks' titles into one line (the pill's old "Also: A · B"),
     and a blocker card (permission, pause, failed turn) shows the agent's ask as its own card under it, never inside.
   2026-12-16, the developer: "Why are you mixing multiple "Needs you" into one? … make sure this doesn't happen not
   only here, but in other places as well": a question's card in the panel also showed a paragraph about a different
   ask (app scopes, one more sign-in) and the question's options again, from the needs_you call's ask and context.
   Guarded by `tests/one-needs-you-item-per-ask.test.ts` and `INVARIANTS` ([docs/needs-you.md](../docs/needs-you.md#one-needs-you-item-per-ask-invariant-910)).
