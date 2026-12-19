876. **PR events go to the PR's owner** (`pr-events-go-to-the-pr-owner`). An open PR that exactly one of a workspace's
   coordinators also registered (the live main agent of another followed, awake workspace that owns one of its open
   handed-off tasks, one way) sends its repairs and `wait_for_checks` results to that coordinator, in its own workspace;
   the main agent's workspace sends no repair for it. An agent that asked to be told is told: a main agent that waits on
   such a PR keeps its own watch, and its message names who has the PR ("With Docs coordinator, who gets the repair;
   merges are yours.") so it doesn't fix it too. The main agent hears one roll-up line at its Stop hook when a
   coordinator's PR turns green or failing, unless its own watch already told it that state. Merges stay with the main
   agent, an ambiguous PR stays where it is, and Coordination tips off changes none of it: these are facts, not advice.
   2026-12-15, question 1 of docs/coordination.md decided A: "a coordinator-owned PR's check results and repair requests
   go to the PR's owner (the coordinator/lead that started it), plus a one-line roll-up for the main agent"; 2026-12-16,
   the caller keeps its watch: "It called wait_for_checks and ended its turn, so if the watch moves, nothing wakes it".
   Guarded by `tests/pr-routing.test.ts` ([docs/workspaces.md](docs/workspaces.md#tasks-obligations)).
