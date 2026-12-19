// A stacked PR never merges into a merged parent's branch (the stale-base invariant). Invented data only: example/app,
// made-up numbers, branches and commits.
import { testStore, rm } from "./support/store-temp-dir";
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Github } from "../server/github";
import { PrActions } from "../server/pr-actions";
import { BrowserBridge } from "../server/browser-bridge";
import { Store } from "../server/store";
import { parsePrNode } from "../server/pr-inbox";
import { landingBranch, mergeBlockers, mergedBase } from "../shared/pr-actions";
import { batchPlan, buildInbox, mergeGlyph, mergeState, railPill, refuseWhy } from "../shared/pr-inbox";
import { UNDO_OF, undoToast } from "../shared/pr-undo";
import type { Pr, Snapshot } from "../shared/model";
import { pr, snapshot, workspace } from "./fixtures";
import { NOW, pr as inboxPr } from "./support/inbox-pr";

const repoMerge = { methods: ["squash", "merge"] as ("squash" | "merge" | "rebase")[], preferred: "squash" as const, autoMerge: true, mergeQueue: false };
const ghSnapshot = (patch: Partial<Snapshot> = {}) => snapshot({ prWorkflow: "github", mergeStateStatus: "CLEAN", reviewDecision: "APPROVED", repoMerge, ...patch });
// What a merge path and an agent read (what to do), and what the page shows beside its Retarget button (what happened).
const BLOCKER = "Base #31 merged: retarget to main";
const STATUS = "Base #31 merged";

// The base branch `feat-a` was #31's head; #31 merged into main and the branch stayed, its tip still #31's merged head.
const staleRef = (tip = "a9", mergedHead = "a9") => ({
  target: { oid: tip }, branchProtectionRule: null,
  associatedPullRequests: { nodes: [] },
  mergedPrs: { nodes: [{ number: 31, headRefOid: mergedHead, baseRefName: "main" }] },
});
const data = (baseRef: unknown, baseRefName = "feat-a") => ({ number: 32, title: "Child", url: "https://github.com/example/app/pull/32", state: "OPEN", headRefOid: "b1", headRefName: "feat-b", baseRefName, isDraft: false, mergeable: "MERGEABLE", mergeStateStatus: "CLEAN", reviewDecision: "APPROVED", reviewThreads: { nodes: [], pageInfo: { hasNextPage: false } }, commits: { nodes: [] }, baseRef });

test("stale-base: one rule reads a base that is a merged PR's branch, never a long-lived branch that moved on", () => {
  assert.deepEqual(mergedBase({ number: 32, baseRefName: "feat-a", baseRef: staleRef() }, "main"), { number: 31, into: "main" });
  // `dev` once merged into main through a PR, then moved on: an integration branch, not a dead one.
  assert.equal(mergedBase({ number: 32, baseRefName: "dev", baseRef: staleRef("d7", "d2") }, "main"), null);
  // An open PR still owns the branch: an ordinary stack.
  assert.equal(mergedBase({ number: 32, baseRefName: "feat-a", baseRef: { ...staleRef(), associatedPullRequests: { nodes: [{ number: 30, state: "OPEN", headRefName: "feat-a" }] } } }, "main"), null);
  // The default branch is never stale, whatever merged from it.
  assert.equal(mergedBase({ number: 32, baseRefName: "main", baseRef: staleRef() }, "main"), null);
  // Not read (an older reply, a deleted branch): unknown, never a block.
  assert.equal(mergedBase({ number: 32, baseRefName: "feat-a", baseRef: null }, "main"), null);
});

test("stale-base: GitHub's full read marks the base, and Merge is refused with a reason that names where to retarget", async () => {
  const github = new Github(async args => args[1] === "graphql" ? JSON.stringify({ data: { repository: { defaultBranchRef: { name: "main" }, p0: data(staleRef()) } } }) : "[]");
  const s = (await github.observe([pr({ key: "example/app#32", number: 32 })])).get("example/app#32")!.snapshot!;
  assert.deepEqual(s.baseMerged, { number: 31, into: "main" });
  assert.equal(landingBranch(s), null, "a merged PR's branch is no landing branch");
  assert.ok(mergeBlockers(pr({ snapshot: { ...ghSnapshot(), ...s, complete: true } })).includes(BLOCKER));
  // The read asks for the base's tip and its merged PR in the request it already makes.
  const query: string[] = [];
  const g2 = new Github(async args => { if (args[1] === "graphql") query.push(args.join(" ")); return args[1] === "graphql" ? JSON.stringify({ data: { repository: { defaultBranchRef: { name: "main" }, p0: data(staleRef("d7", "d2"), "dev") } } }) : "[]"; });
  const moved = (await g2.observe([pr({ key: "example/app#32", number: 32 })])).get("example/app#32")!.snapshot!;
  assert.equal(moved.baseMerged, undefined); assert.equal(moved.baseIsPr, false);
  assert.match(query.join(" "), /target\s*\{\s*oid\s*\}/); assert.match(query.join(" "), /states:\s*\[MERGED\]/);
});

async function fixture(first: Snapshot) {
  let snap = first;
  const root = await mkdtemp(join(tmpdir(), "follow-stale-base-")); const store = testStore(Store, root);
  const child = pr({ key: "example/app#32", number: 32, snapshot: snap });
  await store.mutate(s => s.workspaces.push(workspace({ prs: [child] })));
  const calls: string[] = [];
  const github = {
    observe: async (prs: Pr[]) => new Map(prs.map(p => [p.key, { snapshot: snap, error: null }])),
    merge: async (p: Pick<Pr, "number">) => { calls.push(`merge #${p.number}`); },
    autoMerge: async () => undefined,
    retarget: async (p: Pick<Pr, "number">, base: string) => { calls.push(`retarget #${p.number} ${base}`); },
  };
  const actions = new PrActions(store, github, { invalidate() {}, merge: async () => { calls.push("graphite merge"); } }, new BrowserBridge());
  actions.settle = async () => undefined; actions.savedMethod = () => "merge";
  return { child, calls, actions, read: (s: Snapshot) => { snap = s; }, close: async () => { await actions.close(); await rm(root, { recursive: true, force: true }); } };
}

test("stale-base: a workspace merge of a PR whose untracked parent merged is refused, saying the base merged", async () => {
  // #31 was never tracked: its child alone is in the workspace, based on #31's branch, which belongs to no open PR.
  const f = await fixture(ghSnapshot({ base: "feat-a", headBranch: "feat-b", head: "b1", baseIsPr: false, baseMerged: { number: 31, into: "main" } }));
  try {
    const plan = await f.actions.prepare("workspace", f.child.key, "merge");
    assert.deepEqual(plan.prs[0].blockers, [BLOCKER]);
  } finally { await f.close(); }
});

test("stale-base: the Pull requests page's merge (inboxAct) is refused, and Retarget moves the base to where the parent merged", async () => {
  const f = await fixture(ghSnapshot({ base: "feat-a", headBranch: "feat-b", head: "b1", baseIsPr: false, baseMerged: { number: 31, into: "main" } }));
  try {
    const merged = await f.actions.inboxAct("merge", [f.child], {});
    assert.equal(merged.state, "failed"); assert.match(merged.result, /Base #31 merged: retarget to main/);
    assert.deepEqual(f.calls, [], "nothing merged into the dead branch");
    const moved = await f.actions.inboxAct("retarget", [f.child], {});
    assert.equal(moved.state, "submitted", moved.result);
    assert.deepEqual(f.calls, ["retarget #32 main"]);
    assert.equal(moved.from, "feat-a", "the branch it left, for Undo");
    f.read(ghSnapshot({ base: "main", headBranch: "feat-b", head: "b1" }));
    // Undo puts it back where it was (invariant 372).
    const back = await f.actions.inboxAct("unretarget", [f.child], {}, undefined, "feat-a");
    assert.equal(back.state, "submitted", back.result);
    assert.deepEqual(f.calls, ["retarget #32 main", "retarget #32 feat-a"]);
  } finally { await f.close(); }
});

test("stale-base: the page's read marks the row, which offers Retarget instead of Merge and refuses a merge", () => {
  const node = { number: 32, title: "Child", url: "https://github.com/example/app/pull/32", state: "OPEN", isDraft: false, updatedAt: "2026-03-10T09:00:00Z", additions: 1, deletions: 1, changedFiles: 1,
    baseRefName: "feat-a", headRefName: "feat-b", headRefOid: "b1", author: { login: "kai-dev", name: "Kai Doe" },
    repository: { nameWithOwner: "example/app", viewerPermission: "WRITE", defaultBranchRef: { name: "main" } }, reviewDecision: "APPROVED", mergeStateStatus: "CLEAN", mergeable: "MERGEABLE",
    isInMergeQueue: false, autoMergeRequest: null, commits: { nodes: [] }, reviewRequests: { nodes: [] }, latestReviews: { nodes: [] }, reviewThreads: { totalCount: 0, nodes: [] },
    baseRef: { target: { oid: "a9" }, associatedPullRequests: { nodes: [] }, mergedPrs: { nodes: [{ number: 31, headRefOid: "a9", baseRefName: "main" }] } } };
  const p = parsePrNode(node, ["kai-dev"], new Set())!;
  assert.deepEqual(p.baseMerged, { number: 31, into: "main" });
  const row = inboxPr({ number: 32, baseRef: "feat-a", decision: "approved", baseMerged: { number: 31, into: "main" } });
  const inbox = buildInbox({ prs: [row], logins: ["kai-dev"], now: NOW });
  const r = inbox.rows.get("example/app#32")!;
  assert.equal(r.primary?.action, "retarget");
  assert.equal(r.word.text, STATUS, "the row says what happened; its button says what to do");
  assert.match(refuseWhy("merge", r) ?? "", /base merged/);
  // Every word about it agrees: the pane head and the merge fact never say "Ready to merge" or "Can merge".
  assert.equal(mergeState(r).text, STATUS); assert.equal(mergeGlyph(r.pr).words, STATUS); assert.equal(railPill(r.pr, null).text, STATUS);
  assert.ok(!/retarget/i.test(STATUS) && r.primary?.label === "Retarget to main", "the status never repeats the button");
  assert.deepEqual(batchPlan("retarget", [r.key], inbox).runs.map(x => x.key), [r.key]);
  // A PR on a live base has nothing to retarget.
  const fine = buildInbox({ prs: [inboxPr({ number: 33 })], logins: ["kai-dev"], now: NOW });
  assert.equal(refuseWhy("retarget", fine.rows.get("example/app#33")!), "base not merged");
  // Undo takes it back to the branch it left.
  assert.equal(UNDO_OF.retarget, "unretarget");
  // The worker keeps the branch each PR left (its write record), so the Undo run names only the keys.
  assert.deepEqual(undoToast("retarget", [{ key: r.key, state: "submitted", result: "" }])?.runs, [{ action: "unretarget", keys: [r.key] }]);
});
