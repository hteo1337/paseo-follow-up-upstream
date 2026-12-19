934. **Coordination lanes follow files** (`coordination-lanes-follow-files`). A task's files are the paths or globs it
   declares (`update_obligation` `touches`) plus the files its open PRs change (the first 100 paths, asked on
   GitHub's full read only when none are stored or a probe saw the head move, so a read costs what it did; never kept
   once it merges or closes, never in the lists). Open tasks whose files
   overlap are one lane; a task with no files is a lane of its own, so lanes never outnumber open tasks, and the band
   note counts lanes. A file in `COORDINATION.hotFile` (3) or more open PRs and open tasks is hot, each piece of work
   counted once. Lanes and hot files are facts: `workspace_status` `coordination` and one line in the opened Agent's
   tasks card ("docs/nav.json is in 4 open PRs and 1 task") stay with Coordination tips off. The advice is a tip: the
   write that makes a file hot (or, with the band tip, the hottest one) names it once in its reply. Computed on demand,
   nothing kept between calls or on the tick. 2026-12-14/15: 18 of 31 merged PRs edited one numbered list and 10 one
   screenshot script, so "independent" tasks were one queue; step 2 of docs/coordination.md. Guarded by
   `tests/coordination-lanes.test.ts` and `tests/github-change-first.test.ts`.
