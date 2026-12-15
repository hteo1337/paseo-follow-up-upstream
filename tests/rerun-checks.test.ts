import { testStore, tempDir } from "./support/store-temp-dir";
import test from "node:test";
import assert from "node:assert/strict";
import { Store } from "../server/store";
import { Github } from "../server/github";
import { PrActions } from "../server/pr-actions";
import { BrowserBridge } from "../server/browser-bridge";
import { githubContext, withGithub } from "../server/github-usage";
import { RERUN_HOLD_MS, rerunBlock, rerunResultText } from "../shared/rerun-checks";
import { refuseWhy, BATCH_ACTIONS, FORGE_ACTIONS, batchOf, buildInbox, type InboxPr } from "../shared/pr-inbox";
import { prRowMenu } from "../shared/pr-menu";
import { pr, snapshot, workspace } from "./fixtures";
import { checkedApi } from "./support/checked-graphql";

// Invariant 476 (`rerun-failed-checks-is-one-action`): one rule, one server path, every surface and agent tool on it.
// Every repository, login and check name here is invented.

const HEAD = "0123456789abcdef0123456789abcdef01234567";

test("rerunBlock: open GitHub PRs with failed checks and write access only", () => {
  const ok = { repo: "acme/app", state: "OPEN", failed: 2, head: HEAD, canWrite: true };
  assert.equal(rerunBlock(ok), null);
  assert.equal(rerunBlock({ ...ok, canWrite: undefined }), null, "unknown access is not no access (invariant 7)");
  assert.match(rerunBlock({ ...ok, failed: 0 })!, /no failed checks/);
  assert.match(rerunBlock({ ...ok, state: "MERGED" })!, /not open/);
  assert.match(rerunBlock({ ...ok, head: "" })!, /aren't read yet/);
  assert.match(rerunBlock({ ...ok, canWrite: false })!, /write access/);
  assert.match(rerunBlock({ ...ok, repo: "gitlab.example.com/acme/app" })!, /GitLab/);
});

test("rerunResultText says what ran, what was asked and what can't be rerun", () => {
  assert.equal(rerunResultText("acme/app", 12, { reran: ["lint", "test"], external: [], statuses: [] }), "Rerunning lint and test on #12.");
  assert.equal(rerunResultText("acme/app", 12, { reran: [], external: ["acme-ci"], statuses: ["deploy/preview"] }),
    "Asked acme-ci to run again. deploy/preview reports as a commit status: rerun it where it runs.");
  assert.match(rerunResultText("acme/app", 12, { reran: ["a", "b", "c", "d", "e"], external: [], statuses: [] }), /a, b, c and 2 more/);
  assert.match(rerunResultText("acme/app", 12, { reran: [], external: [], statuses: [] }), /Nothing on #12 could be rerun/);
});

function fakeGithub(runs: unknown[], fail: Record<string, string> = {}) {
  const writes: string[][] = []; const reads: { path: string; ctx: ReturnType<typeof githubContext> }[] = [];
  const run = async (args: string[]) => {
    writes.push(args);
    const refused = Object.entries(fail).find(([path]) => args.includes(path));
    if (refused) throw Object.assign(new Error("gh failed"), { stderr: refused[1] });
    return "";
  };
  const api = checkedApi({ graphql: async () => ({}), rest: async (_repo: string, path: string) => { reads.push({ path, ctx: githubContext() }); return { check_runs: runs }; } });
  return { gh: new Github(run, undefined, undefined, api as never), writes, reads };
}
const actions = (id: number, name: string, conclusion = "failure") => ({ name, status: "completed", conclusion, app: { slug: "github-actions" }, details_url: `https://github.com/acme/app/actions/runs/${id}/job/${id * 10}`, check_suite: { id: id + 1000 } });
const external = (suite: number, name: string) => ({ name, status: "completed", conclusion: "failure", app: { slug: "acme-ci" }, details_url: "https://ci.example.com/x", check_suite: { id: suite } });

test("Github.rerunFailed: one read, one rerun per failed workflow run, one rerequest per other suite, counted under PR actions as a click", async () => {
  const { gh, writes, reads } = fakeGithub([
    actions(1, "lint"), actions(1, "test"), actions(2, "build", "timed_out"),
    { ...actions(3, "e2e"), conclusion: "success" }, { ...actions(4, "deploy"), status: "in_progress", conclusion: null },
    external(77, "acme-ci"), { ...actions(5, "needs-approval"), conclusion: "action_required" },
  ]);
  const out = await withGithub({ priority: "click" }, () => gh.rerunFailed({ repo: "acme/app", number: 12 }, HEAD, ["lint", "test", "build", "acme-ci", "deploy/preview"]));
  assert.equal(reads.length, 1, "one read of the commit's check runs");
  assert.match(reads[0].path, new RegExp(`^repos/acme/app/commits/${HEAD}/check-runs\\?filter=latest`));
  assert.deepEqual(reads[0].ctx, { priority: "click", path: "pr-actions" }, "the developer's click, counted under PR actions (invariant 439)");
  assert.deepEqual(writes.map(w => w.at(-1)), ["repos/acme/app/actions/runs/1/rerun-failed-jobs", "repos/acme/app/actions/runs/2/rerun-failed-jobs", "repos/acme/app/check-suites/77/rerequest"]);
  assert.ok(writes.every(w => w[0] === "api" && w.includes("POST")));
  assert.deepEqual(out, { reran: ["lint", "test", "build"], external: ["acme-ci"], statuses: ["deploy/preview"], refused: [] });
});

test("Github.rerunFailed: a refusal names its checks; all refused throws a plain refusal; GitLab and an unread head never reach GitHub", async () => {
  const some = fakeGithub([actions(1, "lint"), external(77, "acme-ci")], { "repos/acme/app/check-suites/77/rerequest": "HTTP 403: Resource not accessible by integration" });
  const out = await some.gh.rerunFailed({ repo: "acme/app", number: 12 }, HEAD);
  assert.deepEqual(out.reran, ["lint"]);
  assert.equal(out.refused.length, 1); assert.match(out.refused[0], /acme-ci \(HTTP 403/);
  const all = fakeGithub([actions(1, "lint")], { "repos/acme/app/actions/runs/1/rerun-failed-jobs": "HTTP 403: Must have admin rights" });
  await assert.rejects(all.gh.rerunFailed({ repo: "acme/app", number: 12 }, HEAD), /GitHub refused the rerun: lint/);
  const none = fakeGithub([actions(1, "lint")]);
  await assert.rejects(none.gh.rerunFailed({ repo: "gitlab.example.com/acme/app", number: 3 }, HEAD), /GitLab/);
  await assert.rejects(none.gh.rerunFailed({ repo: "acme/app", number: 12 }, "not-a-sha"), /isn't read yet/);
  assert.equal(none.reads.length + none.writes.length, 0);
});

async function prActions(t: test.TestContext) {
  const store = testStore(Store, await tempDir(t, "follow-rerun-"));
  const failing = pr({ key: "acme/app#12", repo: "acme/app", number: 12, snapshot: snapshot({ head: HEAD, failedChecks: ["lint"], otherFailedChecks: ["docs-preview"] }) });
  const green = pr({ key: "acme/app#13", repo: "acme/app", number: 13, snapshot: snapshot({ head: HEAD, failedChecks: [] }) });
  await store.mutate(s => s.workspaces.push(workspace({ id: "ws-rerun", prs: [failing, green] })));
  const calls: { head: string; names: readonly string[] }[] = [];
  let now = 1_000_000;
  // The first run waits on the test's release, so two clicks are both in flight before it answers (no fixed wait).
  let release!: () => void; const gate = new Promise<void>(r => { release = r; });
  const github = { observe: async () => new Map(), rerunFailed: async (_p: unknown, head: string, names: readonly string[] = []) => { calls.push({ head, names }); await gate; return { reran: [...names], external: [], statuses: [], refused: [] }; } };
  const a = new PrActions(store, github as never, { invalidate() {}, merge: async () => undefined } as never, new BrowserBridge(), () => now);
  return { a, calls, release, tick: (ms: number) => { now += ms; } };
}

test("PrActions.rerunChecks: the tracked PR's required and optional failures; two clicks share a run; a click inside the hold answers from the first", async t => {
  const { a, calls, release, tick } = await prActions(t);
  const target = await a.rerunTarget("ws-rerun", "acme/app#12");
  assert.deepEqual(target.failedNames, ["lint", "docs-preview"]);
  const both = Promise.all([a.rerunChecks(target), a.rerunChecks(target)]);
  release();
  const [one, two] = await both;
  assert.equal(one.state, "submitted"); assert.deepEqual(one, two);
  assert.equal(calls.length, 1, "two clicks in flight share one run");
  tick(RERUN_HOLD_MS - 1);
  assert.equal((await a.rerunChecks(target)).state, "submitted"); assert.equal(calls.length, 1, "inside the hold: no second request");
  tick(2);
  await a.rerunChecks(target); assert.equal(calls.length, 2, "after the hold it reruns again");
  const green = await a.rerunChecks(await a.rerunTarget("ws-rerun", "acme/app#13"));
  assert.equal(green.state, "failed"); assert.match(green.result, /no failed checks/);
  assert.equal(calls.length, 2, "refused by the rule before GitHub");
});

const inboxPr = (over: Partial<InboxPr> = {}): InboxPr => ({
  repo: "acme/app", number: 21, title: "Add invoices", url: "https://github.com/acme/app/pull/21", author: { login: "alice", name: "Alice" }, state: "OPEN", draft: false,
  baseRef: "main", headRef: "invoices", headSha: HEAD, pushedAt: 1, updatedAt: 1, additions: 1, deletions: 1, files: 1, threads: { resolved: 0, total: 0, fromOthers: false },
  reviewers: [{ login: "bob", state: "waiting" }], requested: null, yourReview: null, decision: "required",
  checks: { state: "failed", passed: 3, failed: 1, running: 0, failedNames: ["lint"] }, mergeable: "blocked", canMerge: true, autoMerge: false, inQueue: false, ...over,
});

test("The Pull requests page offers Rerun failed checks by the same rule: row menu, batch bar, pr_batch; never on GitLab or without write access", () => {
  assert.ok(BATCH_ACTIONS.includes("rerun_checks"));
  assert.ok(!FORGE_ACTIONS.gitlab.includes("rerun_checks"));
  const inbox = buildInbox({ prs: [inboxPr(), inboxPr({ number: 22, author: { login: "dana", name: "Dana" }, requested: "you", canMerge: false }), inboxPr({ number: 23, checks: { state: "passed", passed: 4, failed: 0, running: 0, failedNames: [] } })], logins: ["alice"], now: 10 });
  const row = (n: number) => inbox.rows.get(`acme/app#${n}`)!;
  assert.equal(refuseWhy("rerun_checks", row(21)), null);
  assert.match(refuseWhy("rerun_checks", row(22))!, /write access/);
  assert.match(refuseWhy("rerun_checks", row(23))!, /no failed checks/);
  assert.ok(prRowMenu({ row: row(21), workspace: false, dispatch: false }).some(i => i.action === "pr_rerun_checks"));
  assert.ok(!prRowMenu({ row: row(23), workspace: false, dispatch: false }).some(i => i.action === "pr_rerun_checks"));
  const bar = batchOf(["acme/app#21", "acme/app#22", "acme/app#23"], inbox).find(b => b.action === "rerun_checks")!;
  assert.deepEqual(bar.keys, ["acme/app#21"]); assert.equal(bar.label, "Rerun checks 1");
});
