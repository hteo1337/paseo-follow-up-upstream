292. **A draft is not an answer** (`a-draft-is-not-an-answer`). Copy and Put in chat only move the answer's text into
   the clipboard or the agent's message box; they record nothing (`follow.answer-question` takes only `send` and
   `resend`), so the question stays open on every surface (the chat's card, Home, the side panel, the sidebar, the
   badge, Catch up, `inbox_list`). A message the developer sends settles it as a pick (invariant 280) when a line
   starts with `Follow-up answer Qn (` and still names one answer: a letter alone or with that option's own label,
   "Something else" with words, or a question without options' words; the note and any words around it are read as
   sent (`chatPick`, `answeredInChat`). It settles at the turn's start (`BriefHost.sentByDeveloper`) and at its end
   (`turnEnded`'s tail); an unrelated or ambiguous message leaves it open for the agent's `record_answer`. While the
   text really sits in the composer the chat's card shows a quiet "In <agent>'s message box, not sent yet" line,
   read live and never stored. The one-time repair `drop-unsent-answers` drops answers stored as `copied` or
   `in-chat` before 2.7. Supersedes invariant 20's waiting-to-be-sent part. 2026-12-06: the developer pressed Put in
   the message box on option A; the card at once read "In your message box · not sent yet" with A ticked as their
   answer, and stayed so after they deleted the text. Guarded by `tests/put-in-box-is-a-draft.test.ts`,
   `tests/optimistic-answers.test.ts`, `tests/answer-status.test.ts` and `INVARIANTS`.
