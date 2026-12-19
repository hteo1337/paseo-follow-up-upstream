205. **An answer in progress is never lost** (`an-answer-in-progress-is-never-lost`). What the developer picked and
   typed on a question before Send (the letter, Something else's words or a pick's note, the open note field, pasted
   images) survives the question leaving the screen and coming back: the chat item remounting, the workspace view
   rebuilt, the panel closed and opened, a reload. It is one draft per question, `questionDraftKey(workspace, question)`
   in `client/question-draft.ts` (memory, then this device's localStorage; images through the image field's own draft,
   IndexedDB on the web), and every surface that answers a question reads and writes it there, never in component
   state: `QuestionBody` (the view, Home, the pill, Catch up, phones) and the chat's brief card for a decision that is a
   tracked question (a brief-only decision keys by the brief, `decisionDraftKey`). So the chat and the view show the same
   draft. Nothing drafted, the form starts from a failed send's payload, else the recorded answer, and never writes that
   seed back; Send clears the draft (the pending answer holds the payload from then on, invariant 53). The key carries
   the workspace (Q numbers repeat across workspaces; a brief-only decision's carries its workspace, else its agent).
   Where there is no localStorage (Paseo's phone app) the draft lives in memory for the session, and no read or write
   throws. Storage never grows: a surface that shows the question answered, withdrawn or removed drops its draft, a
   draft untouched for `DRAFT_MAX_AGE_MS` (14 days) is dropped when read, and at most `DRAFTS_KEPT` stay. 2026-12-02, the
   developer: "when I'm writing an answer, or choosing one, and the question disappears from chat for some reason and
   then comes back, or from the view, it doesn't save the answer": `QuestionBody` reset its kept pick and words to the
   server's copy in a mount effect, its note field was component state, and the chat's card kept its own stores keyed
   by the brief. Guarded by `tests/answer-draft-kept.test.ts` (the real `QuestionBody` and `BriefCard` under the native
   stand-in, remounted in turn), `tests/pick-note-ui.test.ts` and `INVARIANTS`.
