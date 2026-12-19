210. **PR-linked asks expire** (`pr-linked-asks-expire`). An agent's open Review or Action that links PRs stops
   asking once every linked PR is known merged or closed and one of them did so after the `needs_you` call, by GitHub's
   `closedAt` (never Follow-up's own `mergedAt`): the brief closes as "No longer needed · the PR moved on" and the
   finish it flagged leaves Needs you. An ask about PRs that had already ended ("Check production after #12") stays, as
   does one whose close time GitHub hasn't given yet. An unread or open PR keeps the ask; a link that is no PR neither
   blocks nor expires it. Decisions and asks with questions settle through their own lifecycle. Guarded by
   `tests/ask-expires-with-pr.test.ts` and `INVARIANTS` ([docs/needs-you.md](docs/needs-you.md)).
