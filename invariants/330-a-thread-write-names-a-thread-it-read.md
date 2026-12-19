330. **A thread write names a thread it read** (`a-thread-write-names-a-thread-it-read`). Reply, Resolve and Unresolve
   (`follow.pr-thread`: the pane's buttons, `pr_reply`, `pr_resolve`) act only on a thread id the PR's read returned
   (the kept read, else read fresh, else the next pages), never on an id alone: anything else is refused with "That
   thread isn't on #N any more", writing nothing. A resolve or unresolve that changes nothing writes nothing. The
   developer's click runs at once; an agent's is planned first (`follow.pr-thread-plan`, which names the refusal
   when it is read as that agent) and runs on confirm. An agent never replies or resolves where the repository's Review
   comments setting is Fix only or Off (invariant 245); the developer's own click always runs. Guarded by
   `tests/pr-threads.test.ts`.
