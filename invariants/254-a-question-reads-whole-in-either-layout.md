254. **A question reads whole in either layout** (`a-question-reads-whole-in-either-layout`). In the new view's wide
   reader a question is stacked (the question, then its answers under it) unless it is long: past `SHORT_LINES`
   full-width lines with its context, and with room for two columns, it is a newspaper: its first lines (the lead, at
   most `LEAD_LINES`) run the reader's full width, then the rest of it and its context flow in a left column beside the
   answers, sticky on the right. Phones and the side panel always stack. One pure function decides it
   (`questionLayout`, `shared/question-layout.ts`) from the measured width and estimated line counts; the lead is cut at a
   paragraph, else a sentence, else a word, never inside a link, code, emphasis or a list, so the lead and the rest are
   the question's words, whole and in order. 2026-12-05, the developer: the reader always split a question beside its
   answers, "which looks wrong when the text is short". Stacked in a wide reader, the answers stop at `STACK_MAX`
   (720 px), and the reader shows every option's consequence whole (`consequenceLines`). Narrow (a phone, the side
   panel) the question's text always shows: the answers pin to the bottom only while their measured height is at most
   `PIN_SHARE` of the screen (`footPin`), else they follow the text in the scroll and only the Send row pins. 2026-12-05:
   Q5's five answers, pinned on a phone, covered the question. Guarded by `tests/question-layout.test.ts` and the
   status invariant of the same id (its phone check uses `estFormHeight` at 360x640 and 390x844).
