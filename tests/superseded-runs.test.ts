import test from "node:test";
import assert from "node:assert/strict";
import { latestChecks } from "../shared/latest-checks";
import { parsePr, Github } from "../server/github";
import { factsOf, parsePrNode } from "../server/pr-inbox";
import { checksOf } from "../server/gitlab";
import { watchVerdict, type CheckWatch, type WatchedPr } from "../shared/check-watch";
import { checkedApi } from "./support/checked-graphql";

// Invariant 497 (`superseded-runs-never-decide`): only the newest run of each check on a head decides it. A PR opened
// with a label gets two workflow runs on the same head (`opened`, then `labeled`); the first failed its release-note
// check (or was cancelled by the second), and wait_for_checks ended on that while the real run was still queued.
// Every repository, check name and number here is invented.

const HEAD = "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678";
type Run = { name: string; status: string; conclusion: string | null; databaseId?: number; startedAt?: string | null };
const stale: Run = { name: "verify", status: "COMPLETED", conclusion: "FAILURE", databaseId: 4101, startedAt: "2026-03-02T10:00:05Z" };
const cancelled: Run = { ...stale, conclusion: "CANCELLED" };
const queued: Run = { name: "verify", status: "QUEUED", conclusion: null, databaseId: 4107, startedAt: null };
const lint: Run = { name: "lint", status: "COMPLETED", conclusion: "SUCCESS", databaseId: 4102, startedAt: "2026-03-02T10:00:06Z" };

function prNode(runs: Run[]) {
  return {
    number: 41, title: "Add the export button", url: "https://github.com/acme/app/pull/41", state: "OPEN", updatedAt: "2026-03-02T10:01:00Z",
    headRefOid: HEAD, headRefName: "export", baseRefName: "main", isDraft: false, mergeable: "MERGEABLE", mergeStateStatus: "BLOCKED", reviewDecision: "",
    isInMergeQueue: false, autoMergeRequest: null, mergeCommit: null, mergedAt: null, author: { login: "alice" },
    reviewRequests: { pageInfo: { hasNextPage: false }, nodes: [] }, latestReviews: { pageInfo: { hasNextPage: false }, nodes: [] },
    reviewThreads: { pageInfo: { hasNextPage: false }, nodes: [] },
    repository: { nameWithOwner: "acme/app" },
    commits: { nodes: [{ commit: { oid: HEAD, committedDate: "2026-03-02T10:00:00Z", statusCheckRollup: { contexts: {
      totalCount: runs.length, pageInfo: { hasNextPage: false }, nodes: runs.map(r => ({ __typename: "CheckRun", ...r })),
    } } } }] },
  };
}

test("latestChecks keeps the newest run of each name: by id, then start time (queued beats started), then list order", () => {
  assert.deepEqual(latestChecks([stale, lint, queued]).map(r => [r.name, r.databaseId]), [["verify", 4107], ["lint", 4102]]);
  assert.deepEqual(latestChecks([queued, stale]).map(r => r.databaseId), [4107], "an older run listed after a newer one still loses");
  const noIds = [{ name: "verify", startedAt: "2026-03-02T10:00:05Z", conclusion: "FAILURE" }, { name: "verify", startedAt: null, conclusion: null }];
  assert.equal(latestChecks(noIds)[0]!.conclusion, null, "a run not started yet is newer than one that finished");
  assert.equal(latestChecks([{ name: "verify", n: 1 }, { name: "verify", n: 2 }] as { name: string; n: number }[])[0]!.n, 2);
  const mixed = latestChecks<Record<string, unknown>>([{ __typename: "StatusContext", context: "verify", state: "FAILURE" }, { __typename: "CheckRun", name: "verify", status: "QUEUED" }]);
  assert.equal(mixed.length, 2, "a commit status and a check run of the same name never replace each other");
});

test("parsePr: a failed or cancelled superseded run never shows as failed while the newer run is queued", () => {
  for (const old of [stale, cancelled]) {
    const s = parsePr(prNode([old, lint, queued]), "main", "2026-03-02T10:01:00Z", ["verify"]);
    assert.deepEqual(s.failedChecks, []);
    assert.deepEqual(s.otherFailedChecks, []);
    assert.equal(s.checksPending, true);
    assert.equal(s.checksRunning, true);
  }
  const done = parsePr(prNode([stale, lint, { ...queued, status: "COMPLETED", conclusion: "SUCCESS", startedAt: "2026-03-02T10:00:30Z" }]), "main", "2026-03-02T10:01:00Z", ["verify"]);
  assert.deepEqual(done.failedChecks, []);
  assert.equal(done.checksPending, false);
  const realFail = parsePr(prNode([{ ...stale, conclusion: "SUCCESS" }, { ...queued, status: "COMPLETED", conclusion: "FAILURE" }]), "main", "2026-03-02T10:01:00Z", ["verify"]);
  assert.deepEqual(realFail.failedChecks, ["verify"], "the newest run's own failure still counts");
});

test("wait_for_checks keeps waiting on a superseded failure and ends on the newest run's result", () => {
  const watch: CheckWatch = { id: "w1", agentId: "agent-1", workspaceId: "ws-1", prKey: "acme/app#41", url: "", createdAt: "2026-03-02T10:00:00Z", until: "2026-03-02T11:00:00Z", answering: false, runningHead: null } as CheckWatch;
  const watched = (runs: Run[]): WatchedPr => ({ key: "acme/app#41", repo: "acme/app", number: 41, error: null, snapshot: parsePr(prNode(runs), "main", "2026-03-02T10:01:00Z", ["verify"]) });
  const now = Date.parse("2026-03-02T10:01:30Z");
  assert.equal(watchVerdict(watch, watched([stale, lint, queued]), now).fire, null, "the stale failure never ends the wait");
  assert.equal(watchVerdict(watch, watched([cancelled, lint, queued]), now).fire, null, "nor the run the newer one cancelled");
});

test("the Pull requests page: rows and the pane's facts count only the newest run", () => {
  const node = prNode([stale, lint, queued]);
  const row = parsePrNode(node, ["alice"], new Set())!;
  assert.equal(row.checks.state, "running");
  assert.equal(row.checks.failed, 0);
  assert.deepEqual(row.checks.failedNames, []);
  const facts = factsOf(node);
  assert.deepEqual(facts.checks.map(c => [c.name, c.state]), [["verify", "running"], ["lint", "passed"]]);
  assert.equal(facts.checksTotal, 2);
});

test("GitLab: a retried job listed beside its retry counts once, as the retry", () => {
  const mr = { sha: HEAD, head_pipeline: { id: 9, sha: HEAD, status: "running" } };
  const out = checksOf(mr, [
    { id: 501, name: "verify", status: "failed", allow_failure: false, started_at: "2026-03-02T10:00:05Z" },
    { id: 509, name: "verify", status: "pending", allow_failure: false, started_at: null },
  ]);
  assert.deepEqual(out.failedChecks, []);
  assert.equal(out.checksPending, true);
});

test("Rerun failed checks never reruns a run a newer one superseded", async () => {
  const writes: string[][] = [];
  const job = (id: number, name: string, conclusion: string | null, status = "completed") =>
    ({ id, name, status, conclusion, started_at: "2026-03-02T10:00:00Z", app: { slug: "github-actions" }, details_url: `https://github.com/acme/app/actions/runs/${id}/job/${id * 10}`, check_suite: { id: id + 1000 } });
  const api = checkedApi({ graphql: async () => ({}), rest: async () => ({ check_runs: [job(71, "verify", "cancelled"), job(78, "verify", null, "queued"), job(72, "lint", "failure")] }) });
  const gh = new Github(async args => { writes.push(args); return ""; }, undefined, undefined, api as never);
  const out = await gh.rerunFailed({ repo: "acme/app", number: 41 }, HEAD);
  assert.deepEqual(out.reran, ["lint"]);
  assert.deepEqual(writes.map(w => w.at(-1)), ["repos/acme/app/actions/runs/72/rerun-failed-jobs"]);
});
