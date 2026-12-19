382. **The developer's own comments are never fix work** (`own-comments-are-never-fix-work`). A thread the developer
   started, or whose newest comment is theirs (a reply hands it back to the reviewer), or whose reviewer they asked to
   review again, is never something their agent fixes (`threadsToFix`). The review task's fingerprint keeps only each
   thread's id and time, so thread authors never make an old review new work. Guarded by `tests/pr-ownership.test.ts`.
