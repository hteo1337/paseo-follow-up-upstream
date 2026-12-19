64. **A PR summary says the worst** (`a-pr-summary-says-the-worst`). A chip or line that sums up a workspace's PRs
   says the worst of its open PRs, never the first one's: Home's PR chip names the first open PR in stack order with
   the worst state and, at failing checks, counts the PRs failing ("#1058+125 ✗ 4", read aloud "Pull request #1058 and
   125 more, 4 PRs with failed checks" on every surface that draws it, `prChipSpoken`), the same number as the panel's live line, which says failing checks before running ones ("Checks failed
   on 4 PRs", `liveLine`); an open PR with an unknown status keeps it from saying ✓ (`prChip`, `shared/home.ts`). A
   PR that holds a merge says it in the rows' words, "(checks failed)" (`holdReason`). 2026-11-22 (the pr-scale stress render): a 126-PR workspace with four PRs failing read
   "#1001+125 ✓" on Home and "Checks are running" in the panel. Guarded by `INVARIANTS`, `tests/big-stack.test.ts`
   and `tests/home.test.ts`.
