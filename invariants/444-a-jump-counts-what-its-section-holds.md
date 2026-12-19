444. **A jump counts what its section holds** (`a-jump-counts-what-its-section-holds`). The PR pane's jump line
   (Description · Conversation N · Files N, `AnchorLine` in `client/pr-detail.tsx`) counts each section as its own
   heading does: Conversation is its reviews plus every thread, open or resolved, with the ones not loaded yet. A line
   never says "Conversation 0" over a section that lists a review. 2026-12-14: a PR with one bot review and no threads
   read "Conversation 0" above it. Guarded by `tests/pr-jump-counts.test.ts`.
