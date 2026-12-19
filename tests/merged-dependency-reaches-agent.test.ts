// a-merged-dependency-reaches-its-agent (AGENTS.md invariant 433). 2026-12-13, an outside report: an agent opened a PR,
// recorded a task waiting on it (afterPrs, no trigger) and went idle. The PR merged and was promoted an hour later; the
// task came due, but a due task without a trigger is only named at the agent's next turn end, and an idle agent ends
// none, so it sat idle until something else woke it. Now such a task joins the next message like a merge or deploy
// trigger's: Auto-send, the hold and the active window decide when, an archived agent or workspace gets nothing, and an
// agent Paseo merely unloaded (status closed) still gets it, as with every repair.
import { testStore, rm } from "./support/store-temp-dir";
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { queueEngine } from "./support/queue";
import { Engine, type Runtime, type Gateway } from "../server/engine";
import { Store } from "../server/store";
import type { Obligation, Snapshot, Workspace } from "../shared/model";
import { tasksFor } from "../server/tasks";
import { clock, workspace, pr, snapshot } from "./fixtures";

const MAIN = "main-agent";
const waiting = (patch: Partial<Obligation> = {}): Obligation => ({ id: "smoke", title: "Run the import smoke test on staging", status: "waiting", afterPrs: ["example/app#1"], dependencyStage: "merged", evidence: "", enable_follow_up: false, revision: 2, createdBy: MAIN, ...patch });
const merged = snapshot({ state: "MERGED", mergedAt: new Date(clock - 3_600_000).toISOString() });
const ws = (o: Obligation, s: Snapshot = merged, patch: Partial<Workspace> = {}) => workspace({ mainAgentId: MAIN, prs: [pr({ snapshot: s })], obligations: [o], ...patch });

test("a task the main agent recorded as waiting on a PR goes to it once the PR reaches its stage", () => {
  const open = tasksFor(ws(waiting(), snapshot()), clock);
  assert.deepEqual(open.filter(t => t.kind === "obligation"), [], "not before the merge");
  const due = tasksFor(ws(waiting()), clock).filter(t => t.kind === "obligation");
  assert.equal(due.length, 1);
  assert.match(due[0]!.title, /Run the import smoke test on staging \(#1 merged: do it and close the task with evidence\)/);
});

test("only the main agent's own waiting task, without a trigger, on a merge or deploy", () => {
  const none = (o: Obligation, s?: Snapshot) => assert.deepEqual(tasksFor(ws(o, s), clock).filter(t => t.kind === "obligation"), [], JSON.stringify(o));
  none(waiting({ createdBy: "helper-agent" }));
  none(waiting({ createdBy: undefined }));
  none(waiting({ status: "pending" }));
  none(waiting({ status: "done", finishedAt: new Date(clock).toISOString() }));
  none(waiting(), snapshot({ state: "CLOSED" }));
  none(waiting({ dependencyStage: "deployed" }), snapshot({ state: "MERGED", mergedAt: new Date(clock).toISOString(), deployment: { state: "pending", environment: "production", commits: [], evidence: "Not serving yet", observedAt: new Date(clock).toISOString() } }));
  none(waiting({ recheckAt: new Date(clock + 86_400_000).toISOString() }), merged);
  // A trigger already sends the task, exactly once: never a second copy.
  const trig = tasksFor(ws(waiting({ trigger: { event: "merge", delayDays: 0 }, enable_follow_up: true })), clock).filter(t => t.kind === "obligation");
  assert.equal(trig.length, 1);
  assert.doesNotMatch(trig[0]!.title, /do it and close/);
});

async function fixture(t: { after(f: () => unknown): void }, w: Workspace) {
  const root = await mkdtemp(join(tmpdir(), "follow-test-"));
  const store = testStore(Store, root); await store.mutate(s => { s.workspaces.push(w); });
  t.after(() => rm(root, { recursive: true, force: true }));
  let now = clock; let state: Runtime = { busy: false, reason: null, archived: false, mainRecent: true };
  const sends: string[] = [];
  const gateway: Gateway = { prepareRecovery: async () => ({ agentId: "recovery-agent", contextPath: "/fixture/recovery.json" }), observe: async () => state, send: async (_w, _b, text) => { sends.push(text); }, label: async () => undefined };
  const github = { observe: async (prs: { key: string; snapshot: Snapshot | null }[]) => new Map(prs.map(p => [p.key, { snapshot: { ...p.snapshot!, observedAt: new Date(now).toISOString() }, error: null }])) };
  const engine = new Engine(store, github as never, gateway, () => now);
  await queueEngine(engine, gateway, root);
  return { engine, sends, get: async () => (await store.snapshot()).workspaces[0]!, advance: (ms: number) => { now += ms; }, runtime: (s: Runtime) => { state = s; } };
}

test("an unloaded (closed) main agent still gets it, once, with Auto-send on", async t => {
  const f = await fixture(t, ws(waiting(), merged, { enable_auto_sends: true }));
  f.runtime({ busy: false, reason: null, archived: false, mainLoaded: false, mainRecent: true });
  await f.engine.tick(); f.advance(61_000); await f.engine.tick();
  assert.equal(f.sends.length, 1, "Paseo reopens an unloaded agent for it");
  assert.match(f.sends[0]!, /Run the import smoke test on staging/);
  const batch = (await f.get()).batches[0]!;
  await f.engine.acknowledge(MAIN, batch.id, "completed", "Ran the smoke test; recorded the result on the task");
  f.advance(61_000); await f.engine.tick(); f.advance(61_000); await f.engine.tick();
  assert.equal(f.sends.length, 1, "one message per task and fact");
});

test("an archived main agent or workspace gets nothing", async t => {
  const f = await fixture(t, ws(waiting(), merged, { enable_auto_sends: true }));
  f.runtime({ busy: false, reason: null, archived: true, mainRecent: true });
  await f.engine.tick(); f.advance(61_000); await f.engine.tick();
  assert.equal(f.sends.length, 0);
  const g = await fixture(t, ws(waiting(), merged, { enable_auto_sends: true, archived: true }));
  await g.engine.tick(); g.advance(61_000); await g.engine.tick();
  assert.equal(g.sends.length, 0);
});

test("Auto-send off waits for the developer's Send; an agent out of use waits for it too", async t => {
  const off = await fixture(t, ws(waiting(), merged, { enable_auto_sends: false }));
  await off.engine.tick(); off.advance(61_000); await off.engine.tick();
  assert.equal(off.sends.length, 0);
  assert.equal((await off.get()).batches[0]?.tasks[0]?.kind, "obligation", "queued for Send");
  const stale = await fixture(t, ws(waiting(), merged, { enable_auto_sends: true }));
  stale.runtime({ busy: false, reason: null, archived: false, mainRecent: false });
  await stale.engine.tick(); stale.advance(61_000); await stale.engine.tick();
  assert.equal(stale.sends.length, 0, "invariant 1: outside the active window only Send sends");
});

test("upgrade: old waiting tasks whose PRs merged long ago go as one message per workspace, sent once", async t => {
  // The first run after the upgrade finds every such task due at once. They are tasks of one repair batch, so the
  // workspace's main agent gets one message naming them all, still behind Auto-send and the active window.
  const month = 30 * 86_400_000;
  const old = (n: number) => pr({ key: `example/app#${n}`, number: n, snapshot: snapshot({ url: `https://github.com/example/app/pull/${n}`, state: "MERGED", mergedAt: new Date(clock - month).toISOString() }) });
  const past = new Date(clock - month + 86_400_000).toISOString();
  const tasks = ["Check the import dashboard", "Tell support the export is back", "Drop the old feature flag"].map((title, i) =>
    waiting({ id: `old-${i}`, title, afterPrs: [`example/app#${i + 1}`], recheckAt: past }));
  const many = () => workspace({ mainAgentId: MAIN, prs: [old(1), old(2), old(3)], obligations: tasks, enable_auto_sends: true });
  const f = await fixture(t, many());
  await f.engine.tick(); f.advance(61_000); await f.engine.tick();
  assert.equal(f.sends.length, 1, "one message for the workspace, not one per task");
  for (const o of tasks) assert.match(f.sends[0]!, new RegExp(o.title));
  const batch = (await f.get()).batches.find(b => f.sends[0]!.includes(b.id))!;
  assert.equal(batch.tasks.length, 3, "one batch carries all three");
  await f.engine.acknowledge(MAIN, batch.id, "completed", "Did all three and closed the tasks with evidence");
  for (let i = 0; i < 4; i++) { await f.engine.tick(); f.advance(61_000); }
  assert.equal(f.sends.length, 1, "sent once");
  const stale = await fixture(t, many());
  stale.runtime({ busy: false, reason: null, archived: false, mainRecent: false });
  for (let i = 0; i < 4; i++) { await stale.engine.tick(); stale.advance(61_000); }
  assert.equal(stale.sends.length, 0, "an agent out of use waits for Send");
  assert.equal((await stale.get()).batches[0]?.tasks.length, 3, "one batch holds all three for Send");
});
