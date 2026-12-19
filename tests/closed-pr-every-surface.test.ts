import test from "node:test";
import assert from "node:assert/strict";
import { settled, summary, type Obligation } from "../shared/model";
import { prPresentation } from "../shared/pr-status";
import { prChip } from "../shared/home";
import { stackBar } from "../shared/attention";
import { prTally, prTallyText } from "../shared/view-r";
import { overviewPrRows } from "../shared/overview-waits";
import { taskSchedule } from "../shared/task-trigger";
import { taskDue } from "../shared/task-due";
import { taskStatus } from "../shared/task-status";
import { tasksFor } from "../server/tasks";
import { followUpEvents } from "../server/inbox";
import { parsePrNode } from "../server/pr-inbox";
import { parseMrRow } from "../server/gitlab";
import { watchVerdict, type CheckWatch } from "../shared/check-watch";
import { clock, pr, snapshot, workspace } from "./fixtures";

/**
 * A closed PR (closed without merging) is settled on every surface, the same as a merged one: rows, Home, Needs you,
 * task and agent waits, checks notices, the Pull requests page, counts and filters. It is never shown as open, waiting
 * or needing action (`closed-prs-are-settled`, invariant 63; one state per PR, invariant 442). The developer,
 * 2026-11-29: "also closed PR should be marked as settled, it doesn't seem like that".
 */
const observed = new Date(clock).toISOString();
const iso = (ms: number) => new Date(ms).toISOString();
// A closed PR that still carries what would need action if it were open: failed checks, a conflict, a thread to fix.
const closed = (n = 7) => pr({ key: `acme/app#${n}`, repo: "acme/app", number: n, stack: "Old idea", snapshot: snapshot({ state: "CLOSED", observedAt: observed, closedAt: iso(clock - 3_600_000), failedChecks: ["build"], conflict: true, threads: [{ id: "t1", updatedAt: observed }] }) });
const open = (n = 8) => pr({ key: `acme/app#${n}`, repo: "acme/app", number: n, stack: "Current work", snapshot: snapshot({ observedAt: observed }) });
const task = (patch: Partial<Obligation> = {}): Obligation => ({ id: "verify", title: "Verify the rollout", status: "waiting", afterPrs: ["acme/app#7"], enable_follow_up: false, evidence: "", revision: 0, ...patch });

test("rows: a closed PR reads Closed, read by GitHub or recorded by its agent", () => {
  assert.deepEqual(prPresentation(closed()), { label: "Closed", tone: "neutral" });
  const recorded = pr({ key: "acme/app#9", repo: "acme/app", number: 9, snapshot: null, recordedState: "CLOSED" });
  assert.deepEqual(prPresentation(recorded), { label: "Closed", tone: "neutral" });
  assert.equal(settled(recorded), true);
});

test("Home: the chip shows the open PR, never the closed one's failed checks", () => {
  const chip = prChip(workspace({ prs: [closed(), open()] }))!;
  assert.equal(chip.label, "#8");
  assert.notEqual(chip.checks?.tone, "danger");
  const onlyClosed = prChip(workspace({ prs: [closed()] }))!;
  assert.deepEqual(onlyClosed.checks, { text: "closed", tone: "muted" });
  assert.notEqual(summary(workspace({ prs: [closed()] }), clock).status, "waiting");
});

test("Needs you: a closed PR raises no checks, review, conflict or reviewers flag, only its one end notice", () => {
  const w = workspace({ prs: [closed()] });
  const types = followUpEvents({ version: 1, workspaces: [w] } as never, true).map(e => e.event.type);
  assert.deepEqual(types, ["pr_closed"]);
  assert.deepEqual(followUpEvents({ version: 1, workspaces: [w] } as never, false), []);
});

test("repairs: nothing is sent to fix a closed PR", () => {
  assert.deepEqual(tasksFor(workspace({ prs: [closed()] }), clock).filter(t => t.target === "acme/app#7"), []);
});

test("task waits: a task after a closed PR comes due, with or without a merge or deploy trigger", () => {
  const w = workspace({ prs: [closed()] });
  const plain = task();
  assert.equal(taskDue(plain, w, clock)?.due, true);
  assert.match(taskDue(plain, w, clock)!.label, /closed unmerged/);
  for (const event of ["merge", "deploy"] as const) {
    const o = task({ enable_follow_up: true, trigger: { event, delayDays: 0 } });
    const s = taskSchedule(o, { ...w, obligations: [o] }, clock);
    assert.equal(s.ready, true, `a ${event} trigger never waits on a PR that closed unmerged`);
    assert.match(s.label, /closed unmerged/);
    assert.doesNotMatch(taskStatus(o, { ...w, obligations: [o] }, {}, clock).text, /^After /, "never \"After merge\" on a closed PR");
  }
});

test("checks: a watch on a closed PR ends at once with a closed notice", () => {
  const watch: CheckWatch = { id: "w1", agentId: "a", workspaceId: "workspace", prKey: "acme/app#7", url: "", createdAt: iso(clock - 60_000), until: iso(clock + 3_600_000), answering: false, runningHead: null };
  const v = watchVerdict(watch, closed() as never, clock);
  assert.equal(v.fire?.kind, "closed");
  assert.match(v.fire!.text, /closed without merging/);
});

test("counts and the Overview: a closed PR is never counted open or listed as a wait", () => {
  const w = workspace({ prs: [closed(), open()] });
  assert.deepEqual(prTally(w), { open: 1, merged: 0, closed: 1, total: 2 });
  assert.equal(prTallyText(prTally(workspace({ prs: [closed()] }))), "All 1 closed");
  assert.equal(stackBar(workspace({ prs: [closed()] })).closed, 1, "a settled stack shows once nothing is active");
  assert.deepEqual(overviewPrRows(w, clock).flatMap(r => r.kind === "pr" ? [r.key] : r.prs.map(x => x.key)), ["acme/app#8"]);
});

test("the Pull requests page: a closed PR never becomes an open row (GitHub and GitLab)", () => {
  const node = { number: 7, title: "Old idea", url: "https://github.com/acme/app/pull/7", state: "CLOSED", isDraft: false, repository: { nameWithOwner: "acme/app" }, author: { login: "alice" }, updatedAt: observed };
  assert.equal(parsePrNode(node as never, ["alice"], new Set()), null);
  const mr = { iid: 7, title: "Old idea", state: "closed", web_url: "https://gitlab.example.com/acme/app/-/merge_requests/7", author: { username: "alice" }, project_id: 1, references: { full: "acme/app!7" }, updated_at: observed };
  assert.equal(parseMrRow(mr as never, "gitlab.example.com", "alice", new Set(), new Map()), null);
});
