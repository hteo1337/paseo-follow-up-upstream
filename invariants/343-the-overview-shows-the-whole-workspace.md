343. **The Overview shows the whole workspace** (`the-overview-shows-the-whole-workspace`). The new view opens on the
   Overview, a board of everything the developer needs to know at a glance, never on the first ask alone: the goal
   (two lines, Read all), what the main agent is on now, the resources strip (invariant 651); Needs you as **one card**
   whose one head row counts its asks and steps through them numbered 1 to N with ‹ › ("2 of 9" past six asks, past
   four in the side panel, and on a phone), opens one at a time answerable in place (the reader's own page for it, `bare`; "Asked … by" in its title's
   meta line, the one place the view says it), and moves to the next once answered; the main agent's send box (one
   small box, no history: the chat is the agent's own tab; never in the side panel, invariant 348); pull requests by what each waits on (invariant 295's rows);
   tasks, agents, resources, the recent activity Follow-up already keeps (`activityPage`, no new source) and cards.
   Where each tile goes is one pure function (`boardLayout`, `shared/overview-board.ts`): Needs you leads when
   anything needs the developer, with the send box under it, else the send box; columns grow with the reader's width
   (one on a phone and the side panel, then two from 800 px, so a 1440 window is two columns, three and four), never
   more than the content fills (`COLUMN_ROWS` rows a column; beside Needs you, as much as its column), so a sparse
   board on a wide screen is fewer, wider columns, never a blank half; each tile into the shortest column so far (the
   lead's too, under it; by row estimates, then once by the tiles' measured heights, `balanceByHeight`), never an
   empty column. A send step on the board stays one compact card: its repairs, then each failing PR it leaves out as
   one row that says why ("Not in this send") with its one action, the PR's full page a press away. An agent row has
   a live verb only while the agent runs; a closed or idle one reads "closed · last: …" (`agentWords`), and a closed
   main agent's milestone reads "Last:", not "Now:". On a phone and in the side panel the board is flat
   (`FlatBoard`): full-bleed sections with hairlines and 16 px gutters, no tile frames and no icon column. The rules
   the 2026-12-08 review added:
   - **Nothing stretches.** Every tile keeps its own height: an empty bordered box reads broken, whitespace under a
     short column reads calm (2026-12-09 review); a chat with a line or two is never a tall empty box (round 5).
   - **Fold only what doesn't fit** (rulings 4 and 5, round 5 review). Each column's room is the window's height under
     the board less what its tiles draw folded; it goes to the column's tiles in `ROOM_ORDER` (every PR, then its
     stacks open, more activity, every task...), each as much as folding nothing takes (`ColumnRoom`, `useFitRows`).
     A tile weighs that full height in the balance, so a PR tile that will grow never reads as the short column.
   - **Show what exists, once.** Agents whenever there is an agent; the activity from three columns up or whenever the
     board holds fewer than `SPARSE_TILES` tiles, leaving out what the card already holds (an open ask); a Resources
     tile only when the strip folds kinds into "+N" (invariant 651). A sparse board looks small,
     never padded with what is already on screen.
   - **A count lists what it counts.** The PR tile's rows are every open PR (`overviewPrRows`): the waits, then the
     approved ones ("approved · ready to merge"). The dock has no button at zero ("Cards 0", "PRs 0"); a section
     whose items are all settled keeps its button without a count. Where the newest card shows in full (four columns), the Cards tile lists only the
     others, and none means no tile.
   - **A card leads with why it is there.** A PR event's card ("Merge conflict to fix on #7307") shows the named PR's
     facts (`prState`), never the newest PR's, and its chips lead with what is wrong (a failed check, a conflict).
   - **Say it once.** A page in the card never repeats its title: a brief's card carries its own kind and ask, so the
     reader adds only the walk above it.
   - **The card and the index are one thing.** The view holds the card's ask (`boardAsk`); the index marks that row
     beside the Overview row, and on the Overview an ask's index row moves the card to it (no page, no step of the
     history). Off the Overview the row opens its page as before.
   - **Counts agree.** Every PR count in the view is one tally (`prTally`, `shared/view-r.ts`): open PRs (not
     `finishedPr`, invariant 271), with merged and closed beside them. The header says "14 open, 3 merged", the index
     and the dock count 14, the tile says "14 open, 3 merged". The review found "3 of 17 PRs merged", "17" and "14".
   The index keeps its sections as the way to jump (its first row is the Overview; the phone keeps its dock of section
   tiles above the same board). 2026-12-08, the developer, rejecting round 3 (#607): "make an overview that's really an
   overview, like shows everything the user needs at a glance. On a large screen, you can show more stuff", and keep
   "the buttons to easily reach the sections". Guarded by `tests/overview-board.test.ts` (every shape the live survey
   found, at every width; the tally) and `tests/view-r-tab.test.ts` (the card browses in place, the index marks it and
   moves it, Back skips the walk).
