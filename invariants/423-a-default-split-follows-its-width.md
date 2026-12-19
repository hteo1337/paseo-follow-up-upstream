423. **A default split follows its width** (`a-default-split-follows-its-width`). A split's default share is read from
   its own measured width (`ResizableSplit`'s `defaultFraction` may be a function of it, recomputed as the width
   changes, until a drag), never a width measured elsewhere or once at mount, and it is continuous in that width. The
   Pull requests pane is half the page (DESIGN's "default half the window"), growing to the wide pane (its facts
   column) only while the list keeps 560 px for its titles and row facts, at most 0.7 (`prPaneFraction`, `PR_PANE`,
   `shared/split.ts`): 560 px at a 1440 window's page (1120), 800 at 1920's (1600), 1120 at 2560's (2240), and never
   more than a few px of pane for a px of window. 2026-12-12, the live review: in one 1440 window the pane opened at
   559 px straight away and at 722 px after Stats then List (the old default jumped from 0.5 to 0.65 at 1100 px, the
   page about 1120 wide); then the first fix's 722 at 1440 cut the list's titles, dropped its row facts and folded the
   description's table into cards. Guarded by `tests/prs-filter-links.test.ts` and `scripts/screenshots.mjs --only
   prs-links` (both ways in, one width; 1440, 1920 and 2560).
