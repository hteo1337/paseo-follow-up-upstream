import { testStore, tempDir } from "./support/store-temp-dir";
import test from "node:test";
import assert from "node:assert/strict";
import { queueEngine } from "./support/queue";
import { Engine, type Gateway, type Runtime } from "../server/engine";
import { Store } from "../server/store";
import { ACTIVE_SCOPE_MIGRATION } from "../shared/settings";
import { LIMIT_REASON, MAIN_WAIT, PACED_REASON, SETTLE_MS, paceExempt, sendDecision } from "../shared/send-decision";
import { sendingOf, sinceWords, waitingSince } from "../shared/sending";
import { waitingBadge } from "../shared/row-badges";
import { queuedWords } from "../shared/view-r";
import { queuedFix } from "../shared/overview-waits";
import { dueForRead, POLL_IDLE_MS, TICK_MS } from "../shared/poll";
import type { Batch, Snapshot, Workspace } from "../shared/model";
import { clock, pr, snapshot, workspace } from "./fixtures";

/**
 * Invariant 463. a-merged-parent-restacks-at-once: a restack (the PR's own parent merged) goes out once its settle minute
 * passes and the main agent is free; Auto-send's hourly pace (invariant 203) and the turns at once (invariant 133) count
 * it but never hold it, and later merges fold into the queued message. a-held-send-says-since-when: a message queued to go
 * out on its own that is past its settle minute and still waits says what, since when and why on its PR row, Home's row
 * and the sidebar row. 2026-12-14 live: a 5-PR stack's restack sat queued 18 minutes behind the hour's pace while the
 * main agent was idle, and nothing on the PR row or the sidebar said so.
 */

const iso = (ms: number) => new Date(ms).toISOString();
const UTC = "UTC";
const key = (id: string, n: number) => `acme/app#${id}-${n}`;

/** A three-PR stack (#41 base, #42, #43 top) and one unrelated open PR (#44), Auto-send on. */
function stack(id: string): Workspace {
  const prs = [41, 42, 43, 44].map(n => pr({ key: key(id, n), repo: "acme/app", number: n, stack: n === 44 ? "other" : "stack", parent: n === 41 || n === 44 ? null : key(id, n - 1),
    snapshot: snapshot({ head: `${id}-h${n}`, headBranch: `${id}-b${n}`, base: n === 41 || n === 44 ? "main" : `${id}-b${n - 1}`, url: `https://github.com/acme/app/pull/${n}` }) }));
  return workspace({ id, title: `acme ${id}`, mainAgentId: `${id}-main`, enable_auto_sends: true, prs });
}
const conflicted = (id: string) => workspace({ id, title: `acme ${id}`, mainAgentId: `${id}-main`, enable_auto_sends: true,
  prs: [pr({ key: `acme/app#${id}`, number: 7, snapshot: snapshot({ conflict: true }) })] });
/** Six Auto-sends that went out in the last hour (the default pace, invariant 203), settled. */
const pacedOut = (id: string, now: number) => workspace({ id, title: `acme ${id}`, mainAgentId: `${id}-main`, enable_auto_sends: true, prs: [],
  batches: Array.from({ length: 6 }, (_, i): Batch => ({ id: `${id}-b${i}`, messageId: `${id}-m${i}`, tasks: [], state: "completed", automatic: true, createdAt: iso(now - 40 * 60_000 + i * 60_000), sentAt: iso(now - 40 * 60_000 + i * 60_000), settledAt: iso(now - 39 * 60_000 + i * 60_000), attempts: 1, result: "done", recipientAgentId: `${id}-main`, contextPath: null, activityAt: null, acknowledgmentError: null, recoveryHandoffs: [] })) });

/** Engine + queue. GitHub answers from `snaps` (else the stored snapshot); a send starts the agent's turn until `end(id)`. */
async function fixture(t: { after: (f: () => Promise<void>) => void }, ws: Workspace[]) {
  const root = await tempDir(t, "follow-restack-");
  const store = testStore(Store, root);
  await store.mutate(s => { s.workspaces.push(...ws); s.migrations = [ACTIVE_SCOPE_MIGRATION]; });
  let now = clock; const sends: string[] = []; const running = new Set<string>();
  const snaps = new Map<string, Snapshot>();
  const gateway: Gateway = {
    prepareRecovery: async () => ({ agentId: "r", contextPath: "/r.json" }),
    observe: async (w): Promise<Runtime> => ({ busy: running.has(w.id), mainBusy: running.has(w.id) ? "turn" : null, reason: null, archived: false, mainLoaded: true, mainRecent: true }),
    send: async w => { sends.push(w.id); running.add(w.id); },
    label: async () => {},
  };
  const github = { observe: async (list: { key: string; snapshot: unknown }[]) => new Map(list.map(p => [p.key, { snapshot: { ...(snaps.get(p.key) ?? p.snapshot as Snapshot), observedAt: iso(now) }, error: null }])) };
  const engine = new Engine(store, github as never, gateway, () => now);
  await queueEngine(engine, gateway, root, { deliver: async target => { running.add(target.workspaceId!); sends.push(target.workspaceId!); return target.recipients[0]!; } });
  const get = async (id: string) => (await store.snapshot()).workspaces.find(w => w.id === id)!;
  return {
    sends, get, tick: () => engine.tick(), advance: (ms: number) => { now += ms; }, at: () => now, end: (id: string) => { running.delete(id); },
    /** GitHub now shows this PR merged. */
    merge: async (id: string, n: number) => { const p = (await get(id)).prs.find(p => p.key === key(id, n))!; snaps.set(p.key, { ...p.snapshot!, state: "MERGED" }); },
  };
}

test("a restack goes out after its settle minute even when Auto-send's hourly pace is used up; other repairs still wait for the pace", async t => {
  const f = await fixture(t, [pacedOut("busy", clock), stack("w"), conflicted("other")]);
  await f.tick();
  await f.merge("w", 41);
  f.advance(15_000); await f.tick();
  const queued = (await f.get("w")).batches.find(b => b.state === "pending")!;
  assert.deepEqual(queued.tasks.map(t => t.key), [`restack:${key("w", 42)}`], "the merge queues the restack of its child");
  assert.ok(paceExempt(queued));
  f.advance(SETTLE_MS + 1_000); await f.tick();
  assert.deepEqual(f.sends, ["w"], "the restack went out; the conflict repair elsewhere still waits for the pace");
  assert.equal((await f.get("w")).batches.find(b => b.id === queued.id)!.state, "sent");
  const other = await f.get("other");
  assert.equal(other.sendWait, "paced");
  assert.equal(sendDecision(other, f.at()).reason, PACED_REASON);
  assert.equal((await f.get("w")).batches.find(b => b.id === queued.id)!.automatic, true, "it counts toward the pace as an Auto-send");
});

test("a restack goes out while invariant 133's turns at once are all running; another repair waits for a turn", async t => {
  const f = await fixture(t, [conflicted("r1"), conflicted("r2"), stack("w"), conflicted("w3")]);
  // r1 and r2 take the two turns (default maxAutoSends) and keep working.
  await f.tick(); f.advance(SETTLE_MS + 1_000); await f.tick();
  assert.deepEqual([...f.sends].sort(), ["r1", "r2"]);
  await f.merge("w", 41);
  f.advance(15_000); await f.tick();
  f.advance(SETTLE_MS + 1_000); await f.tick();
  assert.ok(f.sends.includes("w"), "the restack went out at once");
  assert.ok(!f.sends.includes("w3"));
  const w3 = await f.get("w3");
  assert.equal(w3.sendWait, "limit");
  assert.equal(sendDecision(w3, f.at()).reason, LIMIT_REASON);
});

test("a later merge folds into the queued restack: one message, sent on the first queue time's settle, naming the newest parent", async t => {
  const f = await fixture(t, [stack("w")]);
  await f.tick();
  await f.merge("w", 41);
  f.advance(15_000); await f.tick();
  const first = (await f.get("w")).batches.find(b => b.state === "pending")!;
  await f.merge("w", 42);
  f.advance(30_000); await f.tick();
  const folded = (await f.get("w")).batches.filter(b => b.state === "pending");
  assert.equal(folded.length, 1);
  assert.equal(folded[0]!.id, first.id, "the same message, updated in place");
  assert.equal(folded[0]!.createdAt, first.createdAt, "the settle clock stays at the first queue time");
  assert.deepEqual(folded[0]!.tasks.map(t => t.key), [`restack:${key("w", 43)}`], "the merged child no longer needs a restack; the top does");
  f.advance(SETTLE_MS - 30_000 + 1_000); await f.tick();
  assert.deepEqual(f.sends, ["w"], "it goes once, a minute after the first merge was seen");
  assert.match((await f.get("w")).batches.find(b => b.id === first.id)!.tasks[0]!.title, /#42 merged/);
});

test("a stack keeps being read for merges after an agent's wait for checks ended: its open, settled parent is read every idle interval", () => {
  const parent = snapshot({ state: "OPEN" });
  const at = clock;
  const read = (now: number, watchedSince: number | null) => dueForRead({ snapshot: parent, error: null, changedAt: null, readAt: at, now, tier: "normal", repoUrgent: false, watchedSince });
  assert.equal(read(at + POLL_IDLE_MS + TICK_MS, null), true, "no watch (the wait timed out): still read within a minute and a tick");
  assert.equal(read(at + POLL_IDLE_MS / 2, null), false, "never every tick when nothing moves");
});

test("a queued send past its settle minute says since when and why on Home's row, its PR row and the sidebar; not while it settles", async t => {
  const f = await fixture(t, [pacedOut("busy", clock), conflicted("other")]);
  await f.tick();
  const settling = await f.get("other");
  const b = settling.batches.find(b => b.state === "pending")!;
  assert.equal(sendingOf(settling, f.at())!.since ?? null, null, "inside the settle minute it is only queued");
  assert.match(sendingOf(settling, f.at())!.line, /^1 repair queued · /);
  assert.equal(waitingBadge(settling, f.at(), UTC), null);
  f.advance(SETTLE_MS + 1_000); await f.tick();
  const held = await f.get("other");
  const s = sendingOf(held, f.at())!;
  assert.equal(s.since, b.createdAt);
  assert.equal(s.line, `1 repair ${sinceWords(b.createdAt, f.at())} · ${PACED_REASON}`);
  const badge = waitingBadge(held, f.at(), UTC)!;
  assert.equal(badge.label, "Conflict fix waiting since 10:00");
  assert.equal(badge.tone, "warning", "held by the pace, not the agent's own turn");
  assert.equal(badge.accessibilityLabel, `Follow-up: Conflict fix waiting since 10:00 · ${PACED_REASON}`);
  const fix = queuedFix(held, f.at(), null)!;
  assert.equal(fix.since, b.createdAt, "the PR row's stack ladder reads it from the queued fix");
  assert.equal(queuedWords([{ kind: "conflict", sent: false }], sinceWords(fix.since!, f.at(), UTC)), "Conflict fix waiting since 10:00");
});

test("a send waiting on the main agent's own turn says since when too, in a muted badge", () => {
  const w = conflicted("w");
  const createdAt = iso(clock);
  w.batches.push({ id: "b", messageId: "m", tasks: [{ key: "conflict:acme/app#w", kind: "conflict", target: "acme/app#w", title: "Resolve merge conflicts on acme/app#7", fingerprint: "f" }], state: "pending", createdAt, sentAt: null, settledAt: null, attempts: 1, result: "", recipientAgentId: null, contextPath: null, activityAt: null, acknowledgmentError: null, recoveryHandoffs: [] });
  w.runtimeBusy = true; w.mainBusy = "turn";
  const now = clock + 5 * 60_000;
  assert.equal(sendDecision(w, now).reason, MAIN_WAIT.turn);
  const badge = waitingBadge(w, now, UTC)!;
  assert.equal(badge.label, "Conflict fix waiting since 10:00");
  assert.equal(badge.tone, "muted");
  assert.equal(waitingSince({ createdAt }, false, clock + SETTLE_MS - 1), null);
  assert.equal(waitingSince({ createdAt }, true, now), null, "going out on this pass is not waiting");
});
