import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { emptyReviewerConfig, reviewerConfig, setReviewerConfig } from "../shared/reviewers";
import { tempDir, trackPersistence } from "./support/store-temp-dir";
import { checkedApi } from "./support/checked-graphql";
import { batchResults, NO_ANSWER_KEPT, queuedOutcomes, RESTARTED_BEFORE_ANSWER, undoToast } from "../shared/pr-undo";
import { PrInbox, STOPPED_BEFORE, type PrInboxDeps } from "../server/pr-inbox";
import { NOW } from "./support/inbox-pr";
import { until } from "./support/until";

// a-page-batch-replies-once-queued: the page's batch replies before GitHub has answered any write, and the rows and
// the Undo toast follow the server's outcomes. 2026-12-15: under load, "Add reviewers to all 8" at ~3.5 s per PR ran
// past the plugin RPC timeout; every row read "Not requested: Plugin RPC timed out" while the server asked them all.

const node = (n: number) => ({
  number: n, title: `Cache the price list ${n}`, url: `https://github.com/example/app/pull/${n}`, state: "OPEN", isDraft: false,
  updatedAt: "2026-03-10T09:00:00Z", additions: 8, deletions: 1, changedFiles: 2, baseRefName: "main", headRefName: `feat/cache-${n}`, headRefOid: `def${n}`,
  author: { login: "kai-dev", name: "Kai Doe" }, repository: { nameWithOwner: "example/app", viewerPermission: "WRITE" },
  reviewDecision: "REVIEW_REQUIRED", mergeStateStatus: "BLOCKED", mergeable: "MERGEABLE", isInMergeQueue: false, autoMergeRequest: null,
  commits: { nodes: [] }, reviewRequests: { nodes: [] }, latestReviews: { nodes: [] }, reviewThreads: { totalCount: 0, nodes: [] }, labels: { nodes: [] },
});
const NUMBERS = [4130, 4131, 4132];
const KEYS = NUMBERS.map(n => `example/app#${n}`);

function deps(dir: string, gate: Promise<void>, acts: unknown[][]): PrInboxDeps {
  return {
    dir, now: () => NOW, on: () => true, workspaceOf: async () => null,
    repoApi: checkedApi({ graphql: async () => { throw new Error("no GitHub read expected"); } }),
    api: checkedApi({ accounts: async () => ["kai-dev"], graphqlAs: async () => ({ data: { viewer: { login: "kai-dev" }, rateLimit: { remaining: 4990, limit: 5000, cost: 1, resetAt: "2026-03-10T13:00:00Z" }, open: { nodes: NUMBERS.map(node) }, merged: { nodes: [] }, requested: { nodes: [] } } }) }),
    // GitHub's write answers only when the test opens the gate.
    act: async (...args) => { acts.push(args); await gate; return { state: "submitted", result: "", asked: ["rin-q"] }; },
  };
}

const settle = async (inbox: PrInbox, id: string, keys: string[]) => {
  let r: ReturnType<typeof batchResults> = null;
  await until(async () => !!(r = batchResults((await inbox.read({})).outcomes, id, keys)), "the batch to settle");
  return r!;
};

test("a-page-batch-replies-once-queued: Add reviewers to all replies before GitHub answers; outcomes carry the batch and whom it asked", async t => {
  const dir = await tempDir(t, "pr-batch-ack-");
  const before = reviewerConfig(); t.after(() => setReviewerConfig(before));
  setReviewerConfig({ ...emptyReviewerConfig(), repos: { "example/app": [{ login: "rin-q", name: null }] } });
  let open!: () => void; const gate = new Promise<void>(res => { open = res; });
  const acts: unknown[][] = [];
  const inbox = trackPersistence(dir, new PrInbox(deps(dir, gate, acts)));
  // The gate stays shut: a reply that waited on GitHub's writes would never come.
  const got: { reply?: Awaited<ReturnType<PrInbox["batch"]>> } = {};
  void inbox.batch("add_reviewers", KEYS, undefined, { ack: true }).then(r => { got.reply = r; });
  await until(() => !!got.reply, "the reply while GitHub's writes are still held");
  const reply = got.reply!;
  assert.ok(reply, "the reply never waits on GitHub's writes");
  assert.ok(reply.batch, "the reply names its batch");
  assert.deepEqual(reply.results.map(r => [r.key, r.state]), KEYS.map(k => [k, "running"]));
  const running = (await inbox.read({})).outcomes;
  for (const k of KEYS) assert.equal(running[k]?.state, "running");
  assert.equal(batchResults(running, reply.batch, KEYS), null, "not settled while a write runs");
  open();
  const results = await settle(inbox, reply.batch, KEYS);
  assert.deepEqual(results.map(r => [r.key, r.state, r.reviewers]), KEYS.map(k => [k, "submitted", ["rin-q"]]));
  // The Undo the page offers reads the same answer the waiting reply gave.
  const toast = undoToast("add_reviewers", results)!;
  assert.deepEqual(toast.runs.map(r => [r.action, r.keys, r.reviewers]), [["remove_reviewers", KEYS, ["rin-q"]]]);
  assert.equal(acts.length, KEYS.length);
  await inbox.close();
});

test("a-page-batch-replies-once-queued: an agent's pr_batch still waits for the answers (no ack)", async t => {
  const dir = await tempDir(t, "pr-batch-ack-");
  const before = reviewerConfig(); t.after(() => setReviewerConfig(before));
  setReviewerConfig({ ...emptyReviewerConfig(), repos: { "example/app": [{ login: "rin-q", name: null }] } });
  const inbox = trackPersistence(dir, new PrInbox(deps(dir, Promise.resolve(), [])));
  const r = await inbox.batch("add_reviewers", KEYS);
  assert.deepEqual(r.results.map(x => x.state), KEYS.map(() => "submitted"));
  await inbox.close();
});

test("a-page-batch-replies-once-queued: a later batch on the same PR settles the earlier one", () => {
  const o = { "example/app#1": { action: "add_reviewers", state: "running" as const, result: "", at: 1, batch: "b2" } };
  assert.deepEqual(batchResults(o, "b1", ["example/app#1"]), [{ key: "example/app#1", state: "uncertain", result: "" }]);
  assert.equal(batchResults(o, "b2", ["example/app#1"]), null);
});

test("a-page-batch-replies-once-queued: every client call of follow.pr-batch asks for the ack", async () => {
  const files = (await readdir("client")).filter(f => f.endsWith(".tsx") || f.endsWith(".ts"));
  let calls = 0;
  for (const f of files) {
    const src = await readFile(join("client", f), "utf8");
    if (!src.includes("prBatchRpc")) continue;
    for (const name of src.matchAll(/const (\w+) = useRpc\(prBatchRpc\)/g)) {
      for (const call of src.matchAll(new RegExp(`\\b${name[1]}\\(\\{([^\\n]*)`, "g"))) {
        calls++;
        assert.match(call[1]!, /\back: true\b/, `${f}: ${name[1]}({...}) must pass ack: true`);
      }
    }
  }
  assert.ok(calls > 0, "found the page's batch call");
});

const withReviewers = (t: { after(f: () => void): void }) => {
  const before = reviewerConfig(); t.after(() => setReviewerConfig(before));
  setReviewerConfig({ ...emptyReviewerConfig(), repos: { "example/app": [{ login: "rin-q", name: null }] } });
};

test("a-page-batch-replies-once-queued: the worker's stop never drops a queued batch silently; what didn't start reads failed", async t => {
  const dir = await tempDir(t, "pr-batch-ack-");
  withReviewers(t);
  let open!: () => void; const gate = new Promise<void>(res => { open = res; });
  const acts: unknown[][] = [];
  const inbox = trackPersistence(dir, new PrInbox(deps(dir, gate, acts)));
  const reply = await inbox.batch("add_reviewers", KEYS, undefined, { ack: true });
  await until(() => acts.length === 1, "the first write to start");
  // The stop comes while the first PR's write is held; that write finishes, the other two never start.
  const closing = inbox.close(10_000);
  open();
  await closing;
  const r = batchResults((await inbox.read({})).outcomes, reply.batch!, KEYS)!;
  assert.deepEqual(r.map(x => x.state), ["submitted", "failed", "failed"]);
  assert.equal(r[1]!.result, STOPPED_BEFORE);
  assert.equal(acts.length, 1, "nothing was sent after the stop");
});

test("a-page-batch-replies-once-queued: a queued batch's running outcome outlives the 10-minute expiry", async t => {
  const dir = await tempDir(t, "pr-batch-ack-");
  withReviewers(t);
  let clock = NOW;
  const inbox = trackPersistence(dir, new PrInbox({ ...deps(dir, new Promise<void>(() => undefined), []), now: () => clock }));
  const reply = await inbox.batch("add_reviewers", KEYS, undefined, { ack: true });
  clock += 11 * 60_000;
  const outcomes = (await inbox.read({})).outcomes;
  for (const k of KEYS) assert.equal(outcomes[k]?.batch, reply.batch, `${k} still reads its batch`);
  assert.equal(batchResults(outcomes, reply.batch!, KEYS), null, "still running, not unconfirmed");
});

test("a-page-batch-replies-once-queued: the reply's running outcomes go into the page's read at once", async () => {
  assert.deepEqual(queuedOutcomes("b1", "add_reviewers", [{ key: "example/app#1", state: "running" }, { key: "example/app#2", state: "failed" }], 5),
    { "example/app#1": { batch: "b1", action: "add_reviewers", state: "running", result: "", at: 5 } });
  // A local edit of the read (markSeen, sections) keeps them, so it can't settle the batch as unconfirmed.
  assert.equal(batchResults({ ...queuedOutcomes("b1", "add_reviewers", [{ key: "example/app#1", state: "running" }], 5) }, "b1", ["example/app#1"]), null);
  const page = await readFile("client/prs.tsx", "utf8");
  assert.match(page, /cache\.cancelQueries\(\{ queryKey: pageKey \}\);\s*cache\.setQueryData<PrInboxView>\(pageKey, old => old && \{ \.\.\.old, outcomes: \{ \.\.\.old\.outcomes, \.\.\.queuedOutcomes\(/);
  const server = await readFile("index.server.ts", "utf8");
  assert.match(server, /stopWorker\(\{ prs: prInboxKept \?\? undefined,/, "the worker's stop closes the page's queue");
});

test("a-page-batch-replies-once-queued: every PR a queued batch runs ends settled, a skipped one too", async t => {
  const dir = await tempDir(t, "pr-batch-ack-");
  withReviewers(t);
  // A stack: 4131 sits on 4130. 4130's write fails, so 4131 is skipped ("a PR below it failed").
  const stacked = (n: number) => n === 4131 ? { ...node(n), baseRefName: "feat/cache-4130" } : node(n);
  const base = deps(dir, Promise.resolve(), []);
  let calls = 0;
  const inbox = trackPersistence(dir, new PrInbox({ ...base,
    api: checkedApi({ accounts: async () => ["kai-dev"], graphqlAs: async () => ({ data: { viewer: { login: "kai-dev" }, rateLimit: { remaining: 4990, limit: 5000, cost: 1, resetAt: "2026-03-10T13:00:00Z" }, open: { nodes: [4130, 4131].map(stacked) }, merged: { nodes: [] }, requested: { nodes: [] } } }) }),
    act: async () => (calls++ === 0 ? { state: "failed", result: "Not allowed here." } : { state: "submitted", result: "", asked: ["rin-q"] }) as never,
  }));
  const keys = ["example/app#4130", "example/app#4131"];
  const reply = await inbox.batch("add_reviewers", keys, undefined, { ack: true });
  const settled = await settle(inbox, reply.batch!, keys);
  assert.deepEqual(settled.map(x => [x.key, x.state, x.result]), [["example/app#4130", "failed", "Not allowed here."], ["example/app#4131", "failed", "Skipped: a PR below it failed."]]);
  const outcomes = (await inbox.read({})).outcomes;
  for (const k of keys) assert.notEqual(outcomes[k]?.state, "running", `${k} is settled on the server too`);
  await inbox.close();
});

test("a-page-batch-replies-once-queued: a write held past the stop's deadline settles as unconfirmed after the restart, never as nothing", async t => {
  const dir = await tempDir(t, "pr-batch-ack-");
  withReviewers(t);
  const held = new Promise<void>(() => undefined); // GitHub never answers this write
  const acts: unknown[][] = [];
  const before = trackPersistence(dir, new PrInbox(deps(dir, held, acts)));
  const reply = await before.batch("add_reviewers", KEYS, undefined, { ack: true });
  await until(() => acts.length === 1, "the first write to start");
  await before.close(20); // the stop's deadline passes with the write still held
  const after = trackPersistence(dir, new PrInbox(deps(dir, Promise.resolve(), [])));
  const view = await after.read({});
  assert.ok(reply.boot && view.boot && reply.boot !== view.boot, "the restarted worker has its own boot");
  const r = batchResults(view.outcomes, reply.batch!, KEYS, { queued: reply.boot, read: view.boot })!;
  assert.deepEqual(r.map(x => [x.state, x.result]), KEYS.map(() => ["uncertain", RESTARTED_BEFORE_ANSWER]));
  await after.close();
});

test("a-page-batch-replies-once-queued: a restart with no stop at all (a kill) settles as unconfirmed too", async t => {
  const dir = await tempDir(t, "pr-batch-ack-");
  withReviewers(t);
  const killed = trackPersistence(dir, new PrInbox(deps(dir, new Promise<void>(() => undefined), [])));
  const reply = await killed.batch("add_reviewers", KEYS, undefined, { ack: true });
  const after = trackPersistence(dir, new PrInbox(deps(dir, Promise.resolve(), [])));
  const view = await after.read({});
  const r = batchResults(view.outcomes, reply.batch!, KEYS, { queued: reply.boot, read: view.boot })!;
  assert.ok(r.every(x => x.state === "uncertain" && x.result === RESTARTED_BEFORE_ANSWER));
  await after.close();
});

test("a-page-batch-replies-once-queued: a same-boot read without the batch (a refresh from before it) waits; past the keep it is unconfirmed", () => {
  assert.equal(batchResults({}, "b1", ["example/app#1"], { queued: "w1", read: "w1" }), null, "an older read never settles the batch");
  assert.deepEqual(batchResults({}, "b1", ["example/app#1"], { queued: "w1", read: "w1", stale: true }), [{ key: "example/app#1", state: "uncertain", result: NO_ANSWER_KEPT }]);
});

test("a-page-batch-replies-once-queued: an earlier batch never writes over a later batch's outcome on the same PR", async t => {
  const dir = await tempDir(t, "pr-batch-ack-");
  withReviewers(t);
  let open!: () => void; const gate = new Promise<void>(res => { open = res; });
  const acts: unknown[][] = [];
  const inbox = trackPersistence(dir, new PrInbox(deps(dir, gate, acts)));
  const first = await inbox.batch("add_reviewers", KEYS, undefined, { ack: true });
  const later = await inbox.batch("add_reviewers", [KEYS[2]!], undefined, { ack: true });
  open();
  // While the first batch writes KEYS[2], the later batch keeps reading running: it settles only from its own write.
  await until(async () => !!batchResults((await inbox.read({})).outcomes, first.batch!, KEYS, { queued: first.boot, read: inbox.boot }), "the first batch to settle");
  const mid = batchResults((await inbox.read({})).outcomes, later.batch!, [KEYS[2]!], { queued: later.boot, read: inbox.boot });
  assert.ok(mid === null || mid[0]!.state === "submitted", "never uncertain before its own write");
  const own = await settle(inbox, later.batch!, [KEYS[2]!]);
  assert.equal(own[0]!.state, "submitted");
  const firstResults = batchResults((await inbox.read({})).outcomes, first.batch!, KEYS)!;
  assert.deepEqual(firstResults.map(x => x.state), ["submitted", "submitted", "uncertain"], "the PR the later batch took over: no Undo for it in the first");
  await inbox.close();
});

test("a-page-batch-replies-once-queued: the page keeps an unconfirmed PR on its row, never clears it to nothing", async () => {
  const page = await readFile("client/prs.tsx", "utf8");
  assert.match(page, /batchResults\(v\.outcomes, id, q\.keys, \{ queued: q\.boot, read: v\.boot, stale: /);
  assert.match(page, /const unsure = results\.filter\(x => x\.state === "uncertain" && x\.result\);\s*if \(unsure\.length\) setPending\(/);
});

test("a-page-batch-replies-once-queued: a read from before the ack holding an EARLIER batch's outcome waits; only a later batch is a takeover", async t => {
  const dir = await tempDir(t, "pr-batch-ack-");
  withReviewers(t);
  const inbox = trackPersistence(dir, new PrInbox(deps(dir, Promise.resolve(), [])));
  const b1 = await inbox.batch("add_reviewers", [KEYS[1]!], undefined, { ack: true });
  await settle(inbox, b1.batch!, [KEYS[1]!]);
  // A read that left before b2's ack and arrives after it, holding b1's (earlier) outcome on the PR b2 acts on.
  const before = { [KEYS[0]!]: { batch: b1.batch!, state: "submitted", result: "" } };
  const b2 = await inbox.batch("add_reviewers", [KEYS[0]!], undefined, { ack: true });
  assert.ok(b2.batch && b2.refused.length === 0, "b2 queues");
  assert.equal(batchResults(before, b2.batch, [KEYS[0]!], { queued: b2.boot, read: inbox.boot }), null, "b1's outcome never settles b2 (no lost Undo)");
  assert.equal((await settle(inbox, b2.batch, [KEYS[0]!]))[0]!.state, "submitted");
  const later = { [KEYS[0]!]: { batch: "b9-1", state: "submitted", result: "" } };
  assert.deepEqual(batchResults(later, b2.batch, [KEYS[0]!], { queued: b2.boot, read: inbox.boot }), [{ key: KEYS[0]!, state: "uncertain", result: "" }], "a later batch still takes the PR over");
  await inbox.close();
});

test("a-page-batch-replies-once-queued: a queued batch hands its own answers to onSettled once its writes ran (an Assistant card's press is recorded with them)", async t => {
  const dir = await tempDir(t, "pr-batch-ack-");
  withReviewers(t);
  let open!: () => void; const gate = new Promise<void>(res => { open = res; });
  const inbox = trackPersistence(dir, new PrInbox(deps(dir, gate, [])));
  const got: { results?: { key: string; state: string }[] } = {};
  const reply = await inbox.batch("add_reviewers", [KEYS[0]!], undefined, { ack: true, onSettled: results => { got.results = results; } });
  assert.equal(reply.results[0]!.state, "running");
  assert.equal(got.results, undefined, "nothing before GitHub answers");
  open();
  await until(() => !!got.results, "onSettled");
  assert.deepEqual(got.results!.map(r => [r.key, r.state]), [[KEYS[0], "submitted"]]);
  await inbox.close();
});

test("a-page-batch-replies-once-queued: the worker records a queued card press from onSettled, never with running results", async () => {
  const src = await readFile("index.server.ts", "utf8");
  assert.match(src, /onSettled: results => record\(results, refused\)/);
  assert.match(src, /if \(!ack\) record\(out\.results, out\.refused\);/);
});
