295. **An Overview row says what it waits on** (`an-overview-row-says-what-it-waits-on`). The new view's Overview (the
   tab, the side panel, a phone) lists each open PR that isn't approved with what it waits on and who moves it, from
   what Follow-up already holds, never GitHub's state alone ("draft"): a repair the agent has (sent, or queued for the
   Send), an open task that names it ("held by a task:" and the task's own timing: a re-check date, a time, the PRs it
   waits for), its repository's maintainers (to start its checks, or to merge it; `whoMerges`), running checks, then
   the PR's own state. One source (`overviewWaits`, `prWait`, `shared/overview-waits.ts`); no surface words a PR's wait
   its own way. Rows that wait on the same thing in the same repository collapse to one row with a count once there are
   `GROUP_MIN` ("9 PRs on octo/engine · waiting for its maintainers to start their checks"), opened in place; what needs
   action comes first, and only a conflict or failed check nobody handles is red. The goal shows two lines with Read
   all, and the main agent's milestone under it ("Now: …"). The head's PR count shows whole or not at all: never a
   count of nothing landed (the stack bar counts only stacks still open, so a busy day read "0 of 21"), never cut to
   "0 of …" (`HEAD_COUNT_MIN`, `client/view-r-header.tsx`). 2026-12-06, the developer on 2.7.0-beta.22: the Overview
   read like a raw dump, 21 flat rows of GitHub states, a parked PR and a conflict merging last in red, and a 7-line
   goal. **A queued fix says why it waits** (`a-queued-fix-says-why-it-waits`): while a repair is queued to go out on
   its own, the head (tab, side panel, phone), the Overview and the PR rows say so and why, in Home's Sending words
   (`queuedFix` over `sendingOf`): "1 repair queued · next when auto-sends resume" while the resource governor holds
   auto-sends, with Home's hold line (`autoSendHold`, "the machine's CPU is under sustained load") once on the Overview
   and Send now where the server would take it. The hold is read through Home's shared `follow.usage` read, only while
   a fix is queued (`client/send-hold.ts`), so an idle view adds no request; the hold box carries Send now, and the
   queued line is said once in the head and once on the PR's row. 2026-12-06: a workspace showed "conflict"
   and "1 to fix" while its conflict fix sat held by the governor, and nothing said why the agent got nothing.
   **Red only when unhandled** (`red-only-when-unhandled`): the head's "N to fix", its stack bar, the index's Pull
   requests count and stack rows and the stack ladder paint a conflict or failed check red only when nobody handles it,
   through the Overview's own test (`fixHandled`, `shownTone`); a fix queued, with the agent, held by a task or the
   maintainers' keeps its count and reads calm. 2026-12-06 review: the head and the index said "1 to fix" in red beside
   an Overview row that said the fix was queued. On a phone the hold box puts Send now under the hold text, so the
   sentence keeps the box's width; wide keeps it beside. **One source for agent state** (`one-source-for-agent-state`):
   the index's Agents line counts the same lines the Overview draws (`workspaceNow` in `sectionSummary`), so a
   compacting main agent reads "1 compacting" there and "compacting its context" on the Overview, never "idle" beside
   it. 2026-12-06 review: the index said "AGENTS 1 idle" while the Overview said the main agent was compacting.
   Guarded by `tests/overview-waits.test.ts` and `scripts/screenshots.mjs --only view-r --shot ^ov-`.
