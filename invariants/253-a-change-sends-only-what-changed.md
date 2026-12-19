253. **A change sends only what changed** (`a-change-sends-only-what-changed`). What Follow-up sends a client is
   bounded by what moved, not by how big a workspace or an install is. A change inside a workspace reaches a client
   that asks for patches (`patch: true` on `follow.workspaces-feed` and `follow.list`) as the items that moved, by id
   (`diffEntry`/`applyEntryPatch`, `shared/list.ts`; `ListCache` keeps each entry's previous version), and the client
   applies a patch only to the copy it is the base of (`from`..`to`), else reads the list whole once; the result is
   exactly the entry a whole push carries. At connect Home opens Paseo's agent subscription with a one-agent page
   (`AGENT_FIRST_PAGE`), never a cursor loop through every page, and takes search's titles from `follow.agent-titles`;
   the first update it sees for an agent counts as activity, so a permission request on an agent it never listed
   still reaches Needs you. Nothing on screen goes missing or late: the same entries, titles and activity, fewer bytes.
   2026-12-05, issue #503 (a big install on a slow phone link): one busy workspace's entry was resent whole on every
   change inside it, and connect listed every agent page by page for titles only. Guarded by
   `tests/feed-bandwidth.test.ts` (byte budgets for one task change and for connect's agent listing, patch round
   trips, a stale base, first-seen activity) and the status invariant of the same id.
