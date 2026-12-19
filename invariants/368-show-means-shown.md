368. **Every Show item draws in every layout** (`show-means-shown`). Display › Show (Branch, Project, Pull request,
   Labels, Last activity) changes what a row draws on wide Home, in the sidebar view and on a phone alike; no layout
   offers an item it ignores. `rowDetail` (`shared/home-arrange.ts`) decides it once for every layout: narrow rows put
   branch, project, the PR and labels on Paseo's detail line; wide Home rows keep the PR chip on their rail and draw
   branch, project and labels on a detail line under the row's first line, above the reason line. Under Grouping ›
   Project the section head already names the project, so no row repeats it. 2026-12-10 (#655): on wide Home rows
   Branch, Project and Labels moved only their checkmark. Guarded by `tests/show-means-shown.test.ts`, which toggles
   each Show item in each layout and fails when a row draws the same with it on and off.
