301. **Wide screens use their width** (`wide-screens-use-their-width`). On a large monitor (2000×1050 and up) the spare
   width goes to more columns, never to longer lines or an empty band: no empty band wider than one pane (the 380 px
   index, `PANE_PX`), and running text keeps its measure (`MEASURE_PX`, 680 px, about 90 characters). The workspace
   view's reader: a question gets its columns from `WIDE_MIN` (its text at the measure, the answers at 440-480 px,
   the note unfolded) and from `BESIDE_MIN` its context in a third column (the note whole, links, the PR, More
   context's ask open until closed); a card reads up to `READER_CARD_MAX` with its reply box beside it; other pages
   keep `READER_TEXT_MAX`, and a PR, task or agent page gets the PR column beside it once the reader holds it
   (`pageSideColumn`: a 1920 window up; 2026-12-09, #592's column folded into round 5) (`shared/question-layout.ts`,
   `questionColumns`). The index is 380 px from a 1600 px view. 1440
   and narrower read as before. `scripts/screenshots.mjs` shoots every desktop shot again at each `--wide` size
   (default 2000×1050; `-w<width>` names), so every render check sees a wide screen. A wide copy's checks measure the window it is drawn in
   (`scrollsSideways`, never a size constant) and its log lines carry its width (`[shots w2000]`): 2026-12-07, ov-tab's
   2000 copy logged "FAIL scrolls sideways" against the 1440 constant, read as a 1440 failure. 2026-12-07, the developer on a
   2000×1050 window: the reader was capped and left-aligned, then a ~500 px empty band, then the column, the page
   empty from a third of the way down and the question's context still behind More: "redesign all the screens to look
   their best on a large screen". Guarded by `tests/wide-screens.test.ts` (fails on 2.7.0-beta.29) and the
   `wide-screens-use-their-width` status invariant; renders: `scripts/screenshots.mjs --only view-r --wide
   2000x1050,2560x1440`.
