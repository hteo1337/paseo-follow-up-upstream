66. **A long stack shows its problems** (`a-long-stack-shows-its-problems`). In the Pull requests card a stack longer
   than `QUIET_FOLD_FROM` folds each run of at least `QUIET_FOLD_MIN` PRs that are only in review into one
   "+N in review" row that expands in place (`quietFold`, `shared/attention.ts`); failures, threads, approvals, drafts
   and unknown statuses keep their own rows in stack order. A section search shows its hits unfolded. 2026-11-22: a
   120-PR stack drew about 8000 px of rows with its seven PRs to fix spread through it. Guarded by
   `tests/big-stack.test.ts`.
