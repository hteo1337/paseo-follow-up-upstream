import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { testStore, rm } from "./support/store-temp-dir";
import { GRAPHITE_DEFAULT_LABEL, NO_QUEUE, graphiteLabelOf, ordinal, requeue, queueButton, queueEventsOf, queueLineShown, queueSettingsLine, queueState, queueWords, resolveQueue, REMOVED_SHOWN_MS, type RepoQueue } from "../shared/merge-queue";
import { buildInbox, narrowWord, refuseWhy, type InboxPr } from "../shared/pr-inbox";
import { prRowMenu } from "../shared/pr-menu";
import { applyChange, emptyPrWorkflowConfig } from "../shared/workflows";
import { PrActions, mergeRoute } from "../server/pr-actions";
import { settingsQueue } from "../server/pr-workflow";
import { BrowserBridge } from "../server/browser-bridge";
import { Store } from "../server/store";
import type { Pr, Snapshot } from "../shared/model";
import { pr, snapshot, workspace } from "./fixtures";

// Invariant 829 merge-uses-the-repo-merge-queue. Invented data only: repositories, people, numbers and labels are made up.
const NOW = Date.now();
const H = 3_600_000;
const GH: RepoQueue = { kind: "github", label: null, from: "github" };
const GT: RepoQueue = { kind: "graphite", label: "merge-queue", from: "label" };

test("829: detection order is the setting, then GitHub's queue, then a Graphite label on a Graphite repository", () => {
  assert.deepEqual(resolveQueue({ graphite: false }), NO_QUEUE);
  assert.deepEqual(resolveQueue({ githubQueue: true, graphite: true, labels: [{ name: "merge-queue" }] }), GH, "GitHub's own queue is the reliable signal");
  assert.deepEqual(resolveQueue({ graphite: true, labels: [{ name: "bug" }, { name: "merge-queue" }] }), GT);
  assert.deepEqual(resolveQueue({ graphite: false, labels: [{ name: "merge-queue" }] }), NO_QUEUE, "a label alone means nothing off Graphite");
  assert.deepEqual(resolveQueue({ setting: { kind: "none" }, graphite: true, labels: [{ name: "merge-queue" }] }), { kind: "none", label: null, from: "setting" }, "No queue turns off a guessed label");
  assert.deepEqual(resolveQueue({ setting: { kind: "none" }, githubQueue: true, graphite: false }), GH, "GitHub enforces its own queue: No queue can't turn it off");
  assert.deepEqual(resolveQueue({ setting: { kind: "graphite", label: "ship-it" }, graphite: false }), { kind: "graphite", label: "ship-it", from: "setting" });
  assert.equal(graphiteLabelOf([{ name: "ship-it", description: "Graphite merge queue" }, { name: "merge-queue" }]), "ship-it", "a description naming Graphite wins");
  for (const name of ["merge-queue", "Merge Queue", "graphite-merge-queue", "merge_queue"]) assert.equal(graphiteLabelOf([{ name }]), name);
  assert.equal(graphiteLabelOf([{ name: "queue-later" }, { name: "needs-merge" }]), null);
  assert.equal(GRAPHITE_DEFAULT_LABEL, "merge-queue");
});

test("829: queue state on GitHub reads position and merging; a removal shows its reason for three days", () => {
  assert.deepEqual(queueState({ open: true, entry: { position: 3, state: "QUEUED" } }, GH, NOW), { state: "queued", position: 3 });
  assert.deepEqual(queueState({ open: true, entry: { position: 1, state: "AWAITING_CHECKS" } }, GH, NOW), { state: "merging" });
  assert.deepEqual(queueState({ open: true, entry: { position: 4, state: "LOCKED" } }, GH, NOW), { state: "merging" });
  const removed = { kind: "removed" as const, at: new Date(NOW - H).toISOString(), reason: "Merge conflicts" };
  assert.deepEqual(queueState({ open: true, events: [{ kind: "added", at: new Date(NOW - 2 * H).toISOString() }, removed] }, GH, NOW), { state: "removed", reason: "Merge conflicts", at: removed.at });
  assert.equal(queueState({ open: true, events: [{ ...removed, at: new Date(NOW - REMOVED_SHOWN_MS - H).toISOString() }] }, GH, NOW), null, "an old removal stops showing");
  assert.equal(queueState({ open: true, events: [removed, { kind: "added", at: new Date(NOW).toISOString() }], entry: null }, GH, NOW), null, "re-added: the latest event decides");
  assert.equal(queueState({ open: false, entry: { position: 1, state: "QUEUED" } }, GH, NOW), null);
  assert.equal(queueState({ open: true, entry: { position: 1, state: "QUEUED" } }, NO_QUEUE, NOW), null);
});

test("829: queue state on Graphite reads the label; Graphite taking it off is a removal, the developer taking it off is not", () => {
  assert.deepEqual(queueState({ open: true, labels: ["Merge-Queue"] }, GT, NOW), { state: "queued", position: null });
  assert.deepEqual(queueState({ open: true, labels: ["merge-queue"], graphiteStatus: "REBASING" }, GT, NOW), { state: "merging" });
  const off = (bot: boolean) => [{ kind: "labeled" as const, at: new Date(NOW - 2 * H).toISOString(), label: "merge-queue" }, { kind: "unlabeled" as const, at: new Date(NOW - H).toISOString(), label: "merge-queue", bot }];
  assert.equal(queueState({ open: true, events: off(true) }, GT, NOW)?.state, "removed");
  assert.equal(queueState({ open: true, events: off(false) }, GT, NOW), null);
  assert.deepEqual(queueState({ open: true, events: off(true), graphiteStatus: "MERGE_CONFLICTS" }, GT, NOW), { state: "removed", reason: "conflicts", at: off(true)[1].at });
});

test("829: queue words, ordinals, the button and the Settings line", () => {
  assert.deepEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd"], [1, 2, 3, 4, 11, 12, 13, 21, 22].map(n => ordinal(n)));
  assert.deepEqual(queueWords({ state: "queued", position: 3 }), { text: "Queued, 3rd", tone: "muted" });
  assert.deepEqual(queueWords({ state: "queued", position: null }), { text: "Queued", tone: "muted" });
  assert.deepEqual(queueWords({ state: "merging" }), { text: "Merging", tone: "muted" });
  assert.deepEqual(queueWords({ state: "removed", reason: "conflicts", at: "" }), { text: "Removed from queue: merge conflicts", tone: "danger" });
  assert.deepEqual(queueWords({ state: "removed", reason: "Checks timed out", at: "" }).text, "Removed from queue: Checks timed out");
  assert.equal(queueButton(1), "Add to merge queue");
  assert.equal(queueButton(3), "Add 3 to merge queue");
  assert.match(queueSettingsLine(GT).text, /Graphite.*merge-queue/);
  assert.match(queueSettingsLine(GH).text, /GitHub/);
  assert.notEqual(queueSettingsLine(GT).from, queueSettingsLine({ ...GT, from: "setting" }).from);
});

test("829: queueEventsOf keeps queue and label events, and who took a label off", () => {
  const events = queueEventsOf([
    { __typename: "AddedToMergeQueueEvent", createdAt: "2026-03-01T10:00:00Z" },
    { __typename: "RemovedFromMergeQueueEvent", createdAt: "2026-03-01T11:00:00Z", reason: "Failed checks" },
    { __typename: "LabeledEvent", createdAt: "2026-03-01T12:00:00Z", label: { name: "merge-queue" }, actor: { __typename: "User" } },
    { __typename: "UnlabeledEvent", createdAt: "2026-03-01T13:00:00Z", label: { name: "merge-queue" }, actor: { __typename: "Bot" } },
    { __typename: "IssueComment", createdAt: "2026-03-01T14:00:00Z" },
  ]);
  assert.deepEqual(events.map(e => e.kind), ["added", "removed", "labeled", "unlabeled"]);
  assert.equal(events[1].reason, "Failed checks");
  assert.equal(events[3].bot, true);
});

// ── The Pull requests page ────────────────────────────────────────────────────

function inboxPr(o: Partial<InboxPr> & { number: number }): InboxPr {
  const repo = o.repo ?? "example/app";
  return {
    repo, title: `Change ${o.number}`, url: `https://github.com/${repo}/pull/${o.number}`,
    author: { login: "kai-dev", name: "Kai Doe" }, state: "OPEN", draft: false,
    baseRef: "main", headRef: `branch-${o.number}`, headSha: `sha${o.number}`,
    pushedAt: NOW - 5 * H, updatedAt: NOW - 3 * H, additions: 10, deletions: 2, files: 1,
    threads: { resolved: 0, total: 0, fromOthers: false }, reviewers: [], requested: null, yourReview: null,
    decision: "approved", checks: { state: "passed", passed: 3, failed: 0, running: 0, failedNames: [] },
    mergeable: "clean", canMerge: true, autoMerge: false, inQueue: false,
    ...o,
  };
}
const rowOf = (p: InboxPr) => buildInbox({ prs: [p], logins: ["kai-dev"], now: NOW }).rows.get(`${p.repo}#${p.number}`)!;

test("829: a ready row on a queued repository says Add to merge queue; one without a queue keeps Merge", () => {
  assert.equal(rowOf(inboxPr({ number: 4201 })).primary?.label, "Merge");
  assert.equal(rowOf(inboxPr({ number: 4202, queue: GH })).primary?.label, "Add to merge queue");
  assert.equal(rowOf(inboxPr({ number: 4203, queue: GT })).primary?.label, "Add to merge queue");
  assert.equal(rowOf(inboxPr({ number: 4204, queue: NO_QUEUE })).primary?.label, "Merge");
});

test("829: a queued row sits in Merging with its place; a removed row says why; the menu offers Remove and Fast-track", () => {
  const queued = rowOf(inboxPr({ number: 4211, queue: GH, inQueue: true, queueEntry: { position: 3, state: "QUEUED" } }));
  assert.equal(queued.section, "merging");
  assert.equal(queued.word?.text, "Queued, 3rd");
  assert.equal(narrowWord(queued, false)?.text, "Queued, 3rd", "a narrow row keeps the queue position, which its section doesn't say");
  assert.equal(refuseWhy("dequeue", queued), null);
  assert.ok(prRowMenu({ row: queued, workspace: null, dispatch: false } as never).some(i => i.action === "pr_dequeue"));
  const labelled = rowOf(inboxPr({ number: 4212, queue: GT, labels: ["merge-queue"] }));
  assert.equal(labelled.section, "merging");
  assert.equal(labelled.word?.text, "Queued");
  const removed = rowOf(inboxPr({ number: 4213, queue: GH, queueEvents: [{ kind: "removed", at: new Date(NOW - H).toISOString(), reason: "Failed checks" }] }));
  assert.equal(removed.word?.text, "Removed from queue: Failed checks");
  assert.equal(removed.word?.tone, "danger");
  const ready = rowOf(inboxPr({ number: 4214, queue: GH }));
  assert.equal(refuseWhy("fast_track", ready), null);
  assert.equal(refuseWhy("dequeue", ready), "not in the merge queue");
  assert.ok(prRowMenu({ row: ready, workspace: null, dispatch: false } as never).some(i => i.action === "pr_fast_track"));
  const graphiteReady = rowOf(inboxPr({ number: 4215, queue: GT }));
  assert.match(refuseWhy("fast_track", graphiteReady) ?? "", /Graphite/);
  const menu = prRowMenu({ row: graphiteReady, workspace: null, dispatch: false } as never);
  assert.ok(menu.some(i => i.action === "pr_fast_track_graphite" && /graphite\.(dev|com)/.test(String(i.arg))), "Graphite's fast-track opens Graphite");
  assert.equal(refuseWhy("fast_track", rowOf(inboxPr({ number: 4216 }))), "no merge queue");
});

// ── Writes through a fake GitHub ──────────────────────────────────────────────

const snap = (o: Partial<Snapshot> = {}): Snapshot => snapshot({ state: "OPEN", head: "h1", headBranch: "feat/x", base: "main", trunk: "main", complete: true, mergeStateStatus: "CLEAN", reviewDecision: "APPROVED", ...o });
function fakeGithub(s: Snapshot) {
  const calls: string[] = [];
  const github = {
    observe: async (prs: Pr[]) => new Map(prs.map(p => [p.key, { snapshot: s, error: null }])),
    queueLabel: async (p: Pr, label: string, add: boolean) => { calls.push(`label ${add ? "+" : "-"}${label} #${p.number}`); },
    enqueue: async (p: Pr, o: { head: string; jump?: boolean }) => { calls.push(`enqueue #${p.number} ${o.head}${o.jump ? " jump" : ""}`); },
    dequeue: async (p: Pr) => { calls.push(`dequeue #${p.number}`); },
    merge: async (p: Pr, o?: { mergeQueue?: boolean }) => { calls.push(`merge #${p.number}${o?.mergeQueue ? " queue" : ""}`); },
    autoMerge: async () => undefined,
    retarget: async () => undefined,
  };
  const graphiteCalls: string[] = [];
  const actions = new PrActions(null as never, github as never, { merge: async () => { graphiteCalls.push("merge"); }, invalidate: () => undefined } as never, { close() {} } as never, Date.now);
  return { calls, graphiteCalls, actions };
}
const target = (n: number): Pr => ({ key: `example/app#${n}`, repo: "example/app", number: n, stack: "s", parent: null, disposition: null, snapshot: null, error: null });

test("829: Merge on a Graphite-queue repository adds the label to the top PR, never calls Graphite's merge", async () => {
  const f = fakeGithub(snap({ prWorkflow: "graphite", graphiteMergeStatus: "READY_TO_MERGE", queue: GT }));
  const reply = await f.actions.inboxAct("merge", [target(4221)], {});
  assert.equal(reply.state, "submitted", reply.result);
  assert.equal(reply.merge, "queued");
  assert.deepEqual(f.calls, ["label +merge-queue #4221"]);
  assert.deepEqual(f.graphiteCalls, []);
  assert.match(reply.result, /to the merge queue on Graphite/);
});

test("829: a repository without a queue keeps today's merge", async () => {
  const f = fakeGithub(snap({ prWorkflow: "graphite", graphiteMergeStatus: "READY_TO_MERGE", queue: NO_QUEUE }));
  const reply = await f.actions.inboxAct("merge", [target(4222)], {});
  assert.equal(reply.merge, "requested", reply.result);
  assert.deepEqual(f.graphiteCalls, ["merge"]);
  assert.deepEqual(f.calls, []);
});

test("829: Remove from queue takes Graphite's label off, or dequeues on GitHub; a PR not in the queue is refused", async () => {
  const g = fakeGithub(snap({ prWorkflow: "graphite", queue: GT, labels: ["merge-queue"] }));
  assert.equal((await g.actions.inboxAct("dequeue", [target(4231)], {})).state, "submitted");
  assert.deepEqual(g.calls, ["label -merge-queue #4231"]);
  const h = fakeGithub(snap({ prWorkflow: "github", queue: GH, inMergeQueue: true, queueEntry: { position: 2, state: "QUEUED" } }));
  assert.equal((await h.actions.inboxAct("dequeue", [target(4232)], {})).state, "submitted");
  assert.deepEqual(h.calls, ["dequeue #4232"]);
  const out = fakeGithub(snap({ prWorkflow: "github", queue: GH }));
  const refused = await out.actions.inboxAct("dequeue", [target(4233)], {});
  assert.equal(refused.state, "failed");
  assert.match(refused.result, /isn't in the merge queue/);
  assert.deepEqual(out.calls, []);
});

test("829: Fast-track jumps GitHub's queue for one PR; Graphite says to use its dialog", async () => {
  const h = fakeGithub(snap({ prWorkflow: "github", queue: GH }));
  const reply = await h.actions.inboxAct("fast_track", [target(4241)], { "example/app#4241": "h1" });
  assert.equal(reply.state, "submitted", reply.result);
  assert.deepEqual(h.calls, ["enqueue #4241 h1 jump"]);
  const g = fakeGithub(snap({ prWorkflow: "graphite", graphiteMergeStatus: "READY_TO_MERGE", queue: GT }));
  const refused = await g.actions.inboxAct("fast_track", [target(4242)], {});
  assert.equal(refused.state, "failed");
  assert.match(refused.result, /Graphite fast-tracks only from its queue dialog/);
  assert.deepEqual(g.calls, []);
});

// ── The workspace's Merge: a pending earlier action is said, and settles from a fresh read ─────────────────

async function workspaceFixture(o: { queued: boolean; headMoved: boolean }) {
  const root = await mkdtemp(join(tmpdir(), "follow-merge-queue-")); const store = testStore(Store, root);
  const repoMerge = { methods: ["squash"] as ("squash" | "merge" | "rebase")[], preferred: "squash" as const, autoMerge: true, mergeQueue: true };
  const p = pr({ snapshot: snapshot({ prWorkflow: "github", mergeStateStatus: "CLEAN", reviewDecision: "APPROVED", repoMerge, queue: GH, head: "a1", headBranch: "feat-a", inMergeQueue: o.queued }) });
  const createdAt = new Date(Date.now() - 2 * 60_000).toISOString();
  await store.mutate(s => s.workspaces.push(workspace({ prs: [p], prActions: [{ id: "earlier", kind: "merge", prs: [p.key], heads: { [p.key]: o.headMoved ? "a0" : "a1" }, createdAt, state: "uncertain", result: "GitHub did not confirm." }] })));
  const github = { observe: async (prs: Pr[]) => new Map(prs.map(x => [x.key, { snapshot: p.snapshot, error: null }])), merge: async () => undefined, autoMerge: async () => undefined, retarget: async () => undefined };
  const actions = new PrActions(store, github as never, { invalidate() {}, merge: async () => undefined }, new BrowserBridge());
  actions.settle = async () => undefined;
  actions.savedMethod = () => "squash";
  return { actions, key: p.key, close: async () => { await actions.close(); await rm(root, { recursive: true, force: true }); } };
}

test("829: an earlier merge a fresh read shows queued settles, and the plan adds to the queue", async () => {
  const f = await workspaceFixture({ queued: true, headMoved: false }); try {
    const plan = await f.actions.prepare("workspace", f.key, "merge");
    assert.ok(!plan.pending, JSON.stringify(plan));
    assert.equal(plan.queue?.kind, "github");
    assert.equal(plan.mergeQueue, true);
    assert.ok(!plan.prs.some(p => p.blockers.some(b => /hasn't confirmed/.test(b))), JSON.stringify(plan.prs));
  } finally { await f.close(); }
});

test("829: an earlier action still in doubt says which and since when, as pending (Check), never the old Retry line", async () => {
  const f = await workspaceFixture({ queued: false, headMoved: true }); try {
    const plan = await f.actions.prepare("workspace", f.key, "merge");
    assert.equal(plan.pending, true);
    const all = [...plan.blockers, ...plan.prs.flatMap(p => p.blockers)].join(" ");
    assert.match(all, /GitHub hasn't confirmed the merge sent 2m ago/);
    assert.doesNotMatch(all, /Check the previous PR action before sending another/);
  } finally { await f.close(); }
});

test("829: Settings draws a repository's Merge queue line only where a queue was found or set", () => {
  assert.equal(queueLineShown({ queue: null, queueSetting: null }), false);
  assert.equal(queueLineShown({ queue: NO_QUEUE, queueSetting: null }), false);
  assert.equal(queueLineShown({ queue: GH, queueSetting: null }), true);
  assert.equal(queueLineShown({ queue: GT, queueSetting: null }), true);
  assert.equal(queueLineShown({ queue: NO_QUEUE, queueSetting: { kind: "none" } }), true);
});

test("829: Settings' merge queue override is saved per repository and cleared with null", () => {
  const config = emptyPrWorkflowConfig();
  applyChange(config, { repo: "example/app", mergeQueue: { kind: "graphite", label: "ship-it" } });
  assert.deepEqual((config.repos as Record<string, { mergeQueue?: unknown }>)["example/app"]?.mergeQueue, { kind: "graphite", label: "ship-it" });
  applyChange(config, { repo: "example/app", mergeQueue: null });
  assert.equal((config.repos as Record<string, unknown>)["example/app"], undefined, "an entry with nothing left is dropped");
});

// CodeRabbit on #829: the route a Merge takes is one answer (mergeRoute), and GitHub's queue goes through GitHub whatever
// the shipping workflow, so a row that says "Add to merge queue" never merges another way.
test("829: one merge route: a Graphite label, else the forge for GitHub's queue whatever the workflow, else Graphite", () => {
  assert.equal(mergeRoute(snap({ prWorkflow: "graphite", queue: GT })), "label");
  assert.equal(mergeRoute(snap({ prWorkflow: "graphite", queue: GH })), "forge");
  assert.equal(mergeRoute(snap({ prWorkflow: "github", queue: GH })), "forge");
  assert.equal(mergeRoute(snap({ prWorkflow: "graphite", queue: NO_QUEUE })), "graphite");
  assert.equal(mergeRoute(snap({ prWorkflow: "github", queue: NO_QUEUE })), "forge");
});

test("829: Merge on a Graphite-workflow PR whose repository has GitHub's queue adds it to GitHub's queue, never Graphite's merge", async () => {
  const f = fakeGithub(snap({ prWorkflow: "graphite", graphiteMergeStatus: "READY_TO_MERGE", queue: GH, repoMerge: { methods: ["squash"], preferred: "squash", autoMerge: true, mergeQueue: true } }));
  const reply = await f.actions.inboxAct("merge", [target(4231)], { "example/app#4231": "h1" });
  assert.equal(reply.state, "submitted", reply.result);
  assert.equal(reply.merge, "queued");
  assert.deepEqual(f.calls, ["merge #4231 queue"]);
  assert.deepEqual(f.graphiteCalls, []);
  assert.match(reply.result, /to the merge queue/);
});

test("829: a saved No queue never turns off GitHub's enforced queue, so a queued merge is never recorded as merged", async () => {
  assert.deepEqual(resolveQueue({ setting: { kind: "none" }, githubQueue: true, graphite: false }), GH);
  assert.deepEqual(resolveQueue({ setting: { kind: "none" }, githubQueue: false, graphite: false }), { kind: "none", label: null, from: "setting" });
  const f = fakeGithub(snap({ prWorkflow: "github", queue: resolveQueue({ setting: { kind: "none" }, githubQueue: true, graphite: false }) }));
  const reply = await f.actions.inboxAct("merge", [target(4232)], { "example/app#4232": "h1" });
  assert.equal(reply.merge, "queued", reply.result);
  assert.deepEqual(f.calls, ["merge #4232 queue"]);
});

test("829: Settings' queue: GitHub's queue survives No queue; a cleared override's result isn't detection; a label needs Graphite", () => {
  assert.deepEqual(settingsQueue({ kind: "none" }, null, true, false), GH);
  assert.deepEqual(settingsQueue({ kind: "graphite", label: "ship-it" }, null, false, true), { kind: "graphite", label: "ship-it", from: "setting" });
  assert.equal(settingsQueue(null, { kind: "graphite", label: "ship-it", from: "setting" }, false, true), null);
  assert.deepEqual(settingsQueue(null, GT, false, false), NO_QUEUE);
  assert.deepEqual(settingsQueue(null, GT, false, true), GT);
  assert.deepEqual(settingsQueue(null, null, true, false), GH);
});

test("829: on GitHub's queue a stacked row's button names the base PR it adds; Graphite's counts the whole stack", () => {
  const stack = (queue: RepoQueue) => {
    const prs = [inboxPr({ number: 4241, queue }), inboxPr({ number: 4242, queue, baseRef: "branch-4241" }), inboxPr({ number: 4243, queue, baseRef: "branch-4242" })];
    return buildInbox({ prs, logins: ["kai-dev"], now: NOW }).rows.get("example/app#4243")!.primary?.label;
  };
  assert.equal(stack(GH), "Add #4241 to merge queue");
  assert.equal(stack(GT), "Add 3 to merge queue");
});

// GitHub's queue takes a stack's base only, so an unconfirmed stack merge is confirmed by its base queued.
async function stackFixture(queue: RepoQueue, queuedNumbers: number[]) {
  const root = await mkdtemp(join(tmpdir(), "follow-merge-queue-")); const store = testStore(Store, root);
  const repoMerge = { methods: ["squash"] as ("squash" | "merge" | "rebase")[], preferred: "squash" as const, autoMerge: true, mergeQueue: queue.kind === "github" };
  const numbers = [4251, 4252, 4253];
  const prs = numbers.map((n, i) => pr({ key: `example/app#${n}`, number: n, parent: i ? `example/app#${numbers[i - 1]}` : null,
    snapshot: snapshot({ prWorkflow: "graphite", state: "OPEN", complete: true, mergeStateStatus: "CLEAN", reviewDecision: "APPROVED", repoMerge, queue, head: `h${n}`, headBranch: `feat-${n}`, base: i ? `feat-${numbers[i - 1]}` : "main",
      inMergeQueue: queue.kind === "github" && queuedNumbers.includes(n), labels: queue.kind === "graphite" && queuedNumbers.includes(n) ? [queue.label!] : [] }) }));
  await store.mutate(s => s.workspaces.push(workspace({ prs, prActions: [{ id: "stack", kind: "merge", prs: prs.map(p => p.key), heads: Object.fromEntries(prs.map(p => [p.key, p.snapshot!.head])), createdAt: new Date(Date.now() - 60_000).toISOString(), state: "uncertain", result: "GitHub did not confirm." }] })));
  const github = { observe: async (asked: Pr[]) => new Map(asked.map(x => [x.key, { snapshot: prs.find(p => p.key === x.key)!.snapshot, error: null }])) };
  const actions = new PrActions(store, github as never, { invalidate() {}, merge: async () => undefined }, new BrowserBridge());
  return { actions, store, close: async () => { await actions.close(); await rm(root, { recursive: true, force: true }); } };
}

test("829: a stack added to GitHub's queue is confirmed by its base queued, and reads as queued", async () => {
  const f = await stackFixture(GH, [4251]); try {
    const out = await f.actions.check("workspace", "stack");
    assert.equal(out.state, "submitted", out.result);
    assert.equal(out.merge, "queued");
    const saved = (await f.store.snapshot()).workspaces[0].prActions[0];
    assert.equal(saved.merge, "queued");
  } finally { await f.close(); }
});

test("829: Graphite's label queue still needs every PR of the stack labelled to confirm", async () => {
  const label: RepoQueue = { kind: "graphite", label: "merge-queue", from: "setting" };
  const f = await stackFixture(label, [4251]); try {
    assert.equal((await f.actions.check("workspace", "stack")).state, "uncertain");
  } finally { await f.close(); }
  const g = await stackFixture(label, [4251, 4252, 4253]); try {
    assert.equal((await g.actions.check("workspace", "stack")).state, "submitted");
  } finally { await g.close(); }
});

test("829: a changed setting re-resolves stored snapshots from what their read found, with no extra tick", () => {
  const github = { queue: GH, repoMerge: { mergeQueue: true }, prWorkflow: "graphite" };
  assert.deepEqual(requeue(github, { kind: "none" }), GH, "No queue can't turn off GitHub's");
  assert.deepEqual(requeue({ queue: GT, prWorkflow: "graphite" }, { kind: "none" }), { kind: "none", label: null, from: "setting" });
  assert.deepEqual(requeue({ queue: GT, prWorkflow: "graphite" }, null), GT, "the guessed label comes back when the override is cleared");
  assert.deepEqual(requeue({ queue: { kind: "graphite", label: "ship-it", from: "setting" }, prWorkflow: "graphite" }, null), NO_QUEUE, "an override's label isn't detection");
  assert.deepEqual(requeue({ queue: NO_QUEUE, prWorkflow: "github" }, { kind: "graphite", label: "ship-it" }), { kind: "graphite", label: "ship-it", from: "setting" });
});
