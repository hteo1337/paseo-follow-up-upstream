import test from "node:test";
import assert from "node:assert/strict";
import { checkVerdict } from "../shared/latest-checks";
import { RERUN_CONCLUSIONS } from "../shared/rerun-checks";
import { PrInbox, pageRerunTarget } from "../server/pr-inbox";
import { checksGlyph } from "../shared/pr-inbox";
import { rerunBlock } from "../shared/rerun-checks";
import { parsePr } from "../server/github";
import { factsOf, parsePrNode } from "../server/pr-inbox";
import { checksOf } from "../server/gitlab";
import { watchVerdict, WATCH_CANCELLED_SETTLE_MS, type CheckWatch, type WatchedPr } from "../shared/check-watch";
import { checksState } from "../shared/pr-status";
import { refuseWhy, mergeState, type Row } from "../shared/pr-inbox";

// Invariant 855 (`a-cancelled-check-never-failed`): a cancelled run is not a failure. A PR opened with a label gets two
// workflow runs on one head; the newer one cancels the older (CI's `concurrency`), whose jobs all end CANCELLED,
// including a job only the older event runs. Before the newer run's jobs exist, every check reads CANCELLED, and the
// checks notice said "3 checks failed: build, smoke, nightly" while build and smoke were about to queue again.
// A required check whose newest run was cancelled with nothing newer (a timeout-minutes limit or a hand-cancel) is its
// own final state: not failed, not awaited; "1 check cancelled", Rerun offered, and wait_for_checks ends on it.
// Every repository, check name and number here is invented.

const HEAD = "0f1e2d3c4b5a69788796a5b4c3d2e1f00f1e2d3c";
type Run = { name: string; status: string; conclusion: string | null; databaseId?: number; startedAt?: string | null };
const old = (name: string, id: number): Run => ({ name, status: "COMPLETED", conclusion: "CANCELLED", databaseId: id, startedAt: "2026-04-07T08:00:02Z" });
const fresh = (name: string, id: number): Run => ({ name, status: "QUEUED", conclusion: null, databaseId: id, startedAt: null });
const cancelledOnly = [old("build", 7201), old("smoke", 7202), old("nightly", 7203)];
const withNewer = [...cancelledOnly, fresh("build", 7290), fresh("smoke", 7291)];

function prNode(runs: Run[]) {
  return {
    number: 62, title: "Speed up the importer", url: "https://github.com/acme/app/pull/62", state: "OPEN", updatedAt: "2026-04-07T08:01:00Z",
    headRefOid: HEAD, headRefName: "importer", baseRefName: "main", isDraft: false, mergeable: "MERGEABLE", mergeStateStatus: "BLOCKED", reviewDecision: "",
    isInMergeQueue: false, autoMergeRequest: null, mergeCommit: null, mergedAt: null, author: { login: "alice" },
    reviewRequests: { pageInfo: { hasNextPage: false }, nodes: [] }, latestReviews: { pageInfo: { hasNextPage: false }, nodes: [] },
    reviewThreads: { pageInfo: { hasNextPage: false }, nodes: [] },
    repository: { nameWithOwner: "acme/app" },
    commits: { nodes: [{ commit: { oid: HEAD, committedDate: "2026-04-07T08:00:00Z", statusCheckRollup: { contexts: {
      totalCount: runs.length, pageInfo: { hasNextPage: false }, nodes: runs.map(r => ({ __typename: "CheckRun", ...r })),
    } } } }] },
  };
}
const snap = (runs: Run[]) => parsePr(prNode(runs), "main", "2026-04-07T08:01:00Z", ["build"]);

test("checkVerdict: one rule for every reader; cancelled, skipped and stale are never failed", () => {
  const run = (status: string, conclusion: string | null) => ({ __typename: "CheckRun", name: "x", status, conclusion });
  assert.equal(checkVerdict(run("COMPLETED", "FAILURE")), "failed");
  assert.equal(checkVerdict(run("COMPLETED", "TIMED_OUT")), "failed");
  assert.equal(checkVerdict(run("COMPLETED", "CANCELLED")), "cancelled");
  assert.equal(checkVerdict(run("COMPLETED", "STALE")), "cancelled");
  assert.equal(checkVerdict(run("COMPLETED", "SKIPPED")), "skipped");
  assert.equal(checkVerdict(run("COMPLETED", "NEUTRAL")), "skipped");
  assert.equal(checkVerdict(run("QUEUED", null)), "running");
  assert.equal(checkVerdict(run("COMPLETED", "SUCCESS")), "passed");
  assert.equal(checkVerdict({ __typename: "StatusContext", context: "ci/deploy", state: "PENDING" }), "running");
  assert.equal(checkVerdict({ __typename: "StatusContext", context: "ci/deploy", state: "ERROR" }), "failed");
});

test("parsePr: superseded cancels and non-required cancels stay silent; a required one with nothing newer is cancelled", () => {
  const before = snap(cancelledOnly);
  assert.deepEqual(before.failedChecks, []);
  assert.deepEqual(before.otherFailedChecks, []);
  assert.deepEqual(before.cancelledChecks, ["build"], "required, nothing newer listed: cancelled (smoke, nightly not required: silent)");
  assert.equal(before.checksPending, false, "cancelled is not awaited");
  const after = snap(withNewer);
  assert.deepEqual(after.failedChecks, []);
  assert.equal(after.cancelledChecks, undefined, "a newer run of build exists: its cancel is superseded and silent");
  assert.equal(after.checksRunning, true);
  assert.equal(checksState(before), "cancelled");
  assert.equal(checksState(after), "running");
});

const watch = { id: "w2", agentId: "agent-2", workspaceId: "ws-2", prKey: "acme/app#62", url: "", createdAt: "2026-04-07T08:00:00Z", until: "2026-04-07T09:00:00Z", answering: false, runningHead: null } as CheckWatch;
const watched = (runs: Run[]): WatchedPr => ({ key: "acme/app#62", repo: "acme/app", number: 62, error: null, snapshot: snap(runs) });
const now = Date.parse("2026-04-07T08:05:00Z");

test("wait_for_checks: never 'failed' on cancelled runs; waits while a newer run may still list its jobs", () => {
  assert.equal(watchVerdict(watch, watched(cancelledOnly), now, now - 30_000).fire, null, "every run cancelled seconds ago: the newer run may not be listed yet");
  assert.equal(watchVerdict(watch, watched(withNewer), now, now - WATCH_CANCELLED_SETTLE_MS).fire, null, "the newer run queued");
  const done = [...cancelledOnly, { ...fresh("build", 7290), status: "COMPLETED", conclusion: "SUCCESS", startedAt: "2026-04-07T08:00:40Z" }, { ...fresh("smoke", 7291), status: "COMPLETED", conclusion: "SUCCESS", startedAt: "2026-04-07T08:00:41Z" }];
  const fire = watchVerdict({ ...watch, runningHead: HEAD }, watched(done), now).fire;
  assert.equal(fire?.kind, "passed", "the older event's own cancelled job (nightly) never fails the newer run");
});

test("wait_for_checks ends on a required check cancelled with nothing newer (a timeout or a hand-cancel)", () => {
  const timedOut = [{ ...old("build", 7301), startedAt: "2026-04-07T07:15:00Z" }, { name: "lint", status: "COMPLETED", conclusion: "SUCCESS", databaseId: 7302, startedAt: "2026-04-07T07:15:01Z" }];
  const fire = watchVerdict({ ...watch, runningHead: HEAD }, watched(timedOut), now, now - WATCH_CANCELLED_SETTLE_MS).fire;
  assert.equal(fire?.kind, "cancelled");
  assert.match(fire!.text, /1 check cancelled on 0f1e2d3: build/);
  assert.doesNotMatch(fire!.text, /failed/);
  assert.match(fire!.text, /rerun_checks/);
  assert.equal(fire!.head, HEAD);
});

test("the Pull requests page: never failed; a tracked PR's cancelled required check offers Rerun", () => {
  const pr = parsePrNode(prNode(cancelledOnly), ["alice"], new Set())!;
  assert.equal(pr.checks.failed, 0);
  assert.notEqual(pr.checks.state, "failed");
  assert.deepEqual(pr.checks.failedNames, []);
  assert.deepEqual(factsOf(prNode(cancelledOnly)).checks.map(c => c.state), ["skipped", "skipped", "skipped"]);
  const row = (checks: typeof pr.checks) => ({ pr: { ...pr, checks, canMerge: true }, mine: true, section: "waiting" }) as unknown as Row;
  assert.equal(refuseWhy("rerun_checks", row(pr.checks)), "no failed checks", "the search alone knows no required checks: nothing to offer");
  const tracked = row({ ...pr.checks, cancelledNames: ["build"] });
  assert.equal(refuseWhy("rerun_checks", tracked), null, "the workspace's read named it: Rerun is offered");
  assert.deepEqual(mergeState(tracked), { text: "1 check cancelled", tone: "warning" });
});

test("GitLab: a canceled job is not a failed one; a required one is cancelled, an allowed-to-fail one silent", () => {
  const out = checksOf({ sha: HEAD, head_pipeline: { id: 11, sha: HEAD, status: "canceled" } }, [{ id: 601, name: "build", status: "canceled", allow_failure: false }, { id: 602, name: "perf", status: "canceled", allow_failure: true }]);
  assert.deepEqual(out.failedChecks, []);
  assert.deepEqual(out.otherFailedChecks, []);
  assert.deepEqual(out.cancelledChecks, ["build"]);
  assert.equal(out.checksPending, false);
});

test("a passing status context of the same name never hides a cancelled check run, in either order", () => {
  const status = { __typename: "StatusContext", context: "build", state: "SUCCESS" };
  const run = { __typename: "CheckRun", ...old("build", 7401) };
  for (const nodes of [[status, run], [run, status]]) {
    const node = prNode([]); (node.commits.nodes[0]!.commit.statusCheckRollup.contexts as { nodes: unknown[] }).nodes = nodes;
    assert.deepEqual(parsePr(node, "main", "2026-04-07T08:01:00Z", ["build"]).cancelledChecks, ["build"]);
  }
});

test("Rerun reruns every run checkVerdict calls cancelled, stale included", () => {
  for (const conclusion of ["CANCELLED", "STALE"]) {
    assert.equal(checkVerdict({ __typename: "CheckRun", name: "build", status: "COMPLETED", conclusion }), "cancelled");
    assert.ok(RERUN_CONCLUSIONS.has(conclusion.toLowerCase()), conclusion);
  }
});

test("the page keeps a workspace's cancellation only while this read's newest run is still cancelled", async () => {
  const inbox = Object.create(PrInbox.prototype) as { d: unknown; withTrackedChecks: (p: unknown, w: string, k: string) => Promise<{ checks: { cancelledNames?: string[] } }> };
  inbox.d = { trackedChecks: () => ({ head: HEAD, failed: [], cancelled: ["build"] }) };
  const still = parsePrNode(prNode([old("build", 7501), { name: "lint", status: "COMPLETED", conclusion: "SUCCESS", databaseId: 7502 }]), ["alice"], new Set())!;
  assert.deepEqual((await inbox.withTrackedChecks(still, "ws-2", "acme/app#62")).checks.cancelledNames, ["build"]);
  const rerun = parsePrNode(prNode([old("build", 7501), { name: "build", status: "COMPLETED", conclusion: "SUCCESS", databaseId: 7590, startedAt: "2026-04-07T08:10:00Z" }]), ["alice"], new Set())!;
  assert.equal((await inbox.withTrackedChecks(rerun, "ws-2", "acme/app#62")).checks.cancelledNames, undefined, "a rerun that passed since wins over the workspace's older read");
});

test("the page's Rerun sends the cancelled checks it offered, and its indicators say cancelled", () => {
  const pr = parsePrNode(prNode(cancelledOnly), ["alice"], new Set())!;
  const tracked = { ...pr, canMerge: true, checks: { ...pr.checks, cancelledNames: ["build"] } };
  const target = pageRerunTarget("acme/app#62", HEAD, tracked);
  assert.deepEqual([target.failed, target.failedNames], [1, ["build"]]);
  assert.equal(rerunBlock(target), null, "the executor accepts what the row offered");
  assert.deepEqual([checksGlyph(tracked).kind, checksGlyph(tracked).words], ["cancelled", "Check cancelled: build"]);
  assert.equal(checksGlyph(pr).kind, "none", "untracked: the search alone names no required check");
});
