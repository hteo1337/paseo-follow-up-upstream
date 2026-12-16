import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { ListCache } from "../server/list-cache";
import { WorkspacesFeed, type WorkspacesEvent } from "../server/feeds";
import { listEntry } from "../shared/list";
import { LAST_KNOWN_MAX_CHARS, LAST_KNOWN_PREFIX } from "../shared/last-known";
import type { State } from "../shared/model";
import { workspace } from "./fixtures";
import { bundleStores, fakeHost, settle } from "./client-stores";

/**
 * Invariant 888, a-feed-resumes-from-its-revision. The worker has answered "what changed since revision R" since
 * 1.3.0-beta.4 (server/list-cache.ts), but the client subscribed to the workspaces feed with no revision, and the same
 * input went out again on every resubscribe and on Paseo's replay after a websocket reconnect: each one resent the
 * whole list (readout #8, 2026-12-15: 435 KB phone / 627 KB Mac per reconnect, resync done 3-5 s after the new socket).
 * The feed's input now names the revision the store holds, kept current on the one object both resends read, and a
 * kept list that names its revision resumes the next client's feed the same way.
 */

const NOW = Date.parse("2026-12-16T09:00:00Z");
const ws = (id: string, title: string) => Object.freeze(workspace({ id, title, prs: [] }));
const stateOf = (...w: ReturnType<typeof ws>[]) => ({ workspaces: w } as unknown as State);
const tick = () => new Promise(r => setImmediate(r));

test("a-feed-resumes-from-its-revision: a subscribe that names the revision it holds gets only the workspaces changed since", async () => {
  let state = stateOf(ws("w1", "Lantern repair"), ws("w2", "Harbor map"), ws("w3", "Kiln schedule"));
  const feed = new WorkspacesFeed(new ListCache(), async () => state, () => null);
  const first: WorkspacesEvent[] = [];
  const off = feed.serve(undefined, async e => { first.push(e); }, { patch: true }); await tick();
  assert.equal(first[0]!.full, true);
  assert.equal(first[0]!.workspaces.length, 3);
  const held = first[0]!.revision;
  off(); // the socket dropped
  state = stateOf(state.workspaces[0]!, ws("w2", "Harbor map, redrawn"), state.workspaces[2]!);
  await feed.changed();
  const again: WorkspacesEvent[] = [];
  feed.serve(held, async e => { again.push(e); }, { patch: true }); await tick();
  assert.equal(again[0]!.full, false, "the resubscribe is answered with a delta");
  assert.equal(again[0]!.since, held);
  assert.deepEqual([...again[0]!.workspaces, ...again[0]!.patches ?? []].map(w => w.id), ["w2"], "only the workspace that changed while it was away");
  // Nothing changed: the first answer still goes out (it says the copy is current), empty.
  const current: WorkspacesEvent[] = [];
  feed.serve(again[0]!.revision, async e => { current.push(e); }, { patch: true }); await tick();
  assert.equal(current[0]!.full, false);
  assert.equal(current[0]!.workspaces.length, 0);
});

test("a-feed-resumes-from-its-revision: a revision from before a worker restart is answered whole", async () => {
  const state = stateOf(ws("w1", "Lantern repair"));
  // Revisions start at the worker's boot time: the restarted worker boots a minute later.
  mock.timers.enable({ apis: ["Date"], now: NOW });
  try {
    const before = new WorkspacesFeed(new ListCache(), async () => state, () => null);
    const got: WorkspacesEvent[] = [];
    before.serve(undefined, async e => { got.push(e); }); await tick();
    mock.timers.tick(60_000);
    const restarted = new WorkspacesFeed(new ListCache(), async () => state, () => null);
    const after: WorkspacesEvent[] = [];
    restarted.serve(got[0]!.revision, async e => { after.push(e); }); await tick();
    assert.equal(after[0]!.full, true, "the new worker can't diff from the old one's revision");
  } finally { mock.timers.reset(); }
});

test("a-feed-resumes-from-its-revision: a resubscribe and Paseo's reconnect replay both send the revision the store holds", { timeout: 60_000 }, async () => {
  const stores = await bundleStores();
  mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: NOW });
  // While the feed is down the store polls with the revision it holds; this worker has nothing newer.
  const host = fakeHost(true, { "follow.list": { workspaces: [], full: false, revision: 20, since: 20, removed: [], error: null } });
  const live = stores.createLiveStore(host.client as never) as unknown as { stop(): void; all(): { title: string }[]; heard(): boolean };
  const step = async (ms = 250) => { mock.timers.tick(ms); await settle(); };
  const feedSubs = () => host.subscribed.filter(s => s.name === "follow.workspaces-feed");
  try {
    await step();
    assert.equal(feedSubs()[0]!.sent, JSON.stringify({ patch: true }), "a store with nothing held asks for the whole list");
    host.push("follow.workspaces-feed", { revision: 10, full: true, workspaces: [listEntry(ws("w1", "Lantern repair")), listEntry(ws("w2", "Harbor map"))], removed: [], error: null });
    await step();
    host.push("follow.workspaces-feed", { revision: 20, since: 10, full: false, workspaces: [listEntry(ws("w2", "Harbor map, redrawn"))], removed: [], error: null });
    await step();
    // Paseo replays the subscription it was given after a websocket reconnect: the same input object, read again.
    assert.deepEqual(feedSubs()[0]!.input, { patch: true, since: 20 }, "the replayed input names the revision held now");
    // The worker closed the subscription (a reload): Follow-up subscribes again.
    host.closeAll();
    await step(1_100);
    const resub = feedSubs().at(-1)!;
    assert.equal(feedSubs().length, 2);
    assert.deepEqual(JSON.parse(resub.sent), { patch: true, since: 20 }, "the resubscribe names the revision it holds");
    // The worker answers with only what changed since; the rest stays as held.
    host.push("follow.workspaces-feed", { revision: 30, since: 20, full: false, workspaces: [listEntry(ws("w1", "Lantern repair, relit"))], removed: [], error: null });
    await step();
    assert.deepEqual(live.all().map(w => w.title).sort(), ["Harbor map, redrawn", "Lantern repair, relit"]);
    assert.equal((feedSubs()[1]!.input as { since?: number }).since, 30);
    // An older worker names no revision: the store stops naming one too.
    host.push("follow.workspaces-feed", { full: true, workspaces: [listEntry(ws("w1", "Lantern repair"))], removed: [], error: null });
    await step();
    assert.deepEqual(feedSubs()[1]!.input, { patch: true });
  } finally { live.stop(); mock.timers.reset(); }
});

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; }, key: i => [...m.keys()][i] ?? null, getItem: k => m.get(k) ?? null,
    setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, clear: () => m.clear(),
  };
}

test("a-feed-resumes-from-its-revision: the next client resumes from the kept revision, within the keep caps", { timeout: 60_000 }, async () => {
  const stores = await bundleStores();
  const g = globalThis as { localStorage?: Storage };
  const before = g.localStorage; g.localStorage = memoryStorage();
  mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: NOW });
  const step = async (ms = 250) => { mock.timers.tick(ms); await settle(); };
  const run = async (push: (host: ReturnType<typeof fakeHost>) => void) => {
    const end = stores.startLastKnownClient();
    const host = fakeHost(true);
    const live = stores.createLiveStore(host.client as never) as unknown as { stop(): void; all(): { title: string }[]; heard(): boolean };
    await step();
    push(host); await step();
    return { host, live, stop: () => { stores.keepLastKnown(); live.stop(); end(); } };
  };
  try {
    stores.clearLastKnown();
    const stamps = { w1: { "example/api#7": ["2026-12-16T08:59:00.000Z"] as [string] } };
    const first = await run(h => {
      h.push("follow.workspaces-feed", { revision: 40, full: true, workspaces: [listEntry(ws("w1", "Lantern repair")), listEntry(ws("w2", "Harbor map"))], removed: [], reads: stamps, error: null });
    });
    first.stop();

    const second = await run(() => undefined);
    try {
      const sub = second.host.subscribed.find(s => s.name === "follow.workspaces-feed")!;
      assert.deepEqual(JSON.parse(sub.sent), { patch: true, since: 40 }, "the feed asks for what changed since the kept copy");
      assert.deepEqual(second.live.all().map(w => w.title).sort(), ["Harbor map", "Lantern repair"], "the kept list draws first");
      assert.equal(second.live.heard(), false, "a kept list is not the worker's answer");
      second.host.push("follow.workspaces-feed", { revision: 50, since: 40, full: false, workspaces: [listEntry(ws("w2", "Harbor map, redrawn"))], removed: ["w1"], error: null });
      await step();
      assert.deepEqual(second.live.all().map(w => w.title), ["Harbor map, redrawn"], "the delta applies on the kept copy");
      assert.equal(second.live.heard(), true);
    } finally { second.stop(); }

    // Over the keep cap nothing is kept (#873's rule), so the next client asks for the whole list.
    const big = "x".repeat(LAST_KNOWN_MAX_CHARS);
    const third = await run(h => {
      h.push("follow.workspaces-feed", { revision: 60, full: true, workspaces: [listEntry(workspace({ id: "w9", title: "Long goal", goal: big, prs: [] }))], removed: [], error: null });
    });
    third.stop();
    const fourth = await run(() => undefined);
    try {
      const sub = fourth.host.subscribed.find(s => s.name === "follow.workspaces-feed")!;
      assert.deepEqual(JSON.parse(sub.sent), { patch: true }, "nothing kept, nothing to resume from");
    } finally { fourth.stop(); }

    // A list kept by the client before this one (entries only, no revision) still draws, and resumes nothing.
    stores.clearLastKnown();
    g.localStorage!.setItem(`${LAST_KNOWN_PREFIX}workspaces`, JSON.stringify({ format: 2, at: NOW, value: [listEntry(ws("w5", "Kiln schedule"))] }));
    const fifth = await run(() => undefined);
    try {
      const sub = fifth.host.subscribed.find(s => s.name === "follow.workspaces-feed")!;
      assert.deepEqual(JSON.parse(sub.sent), { patch: true });
      assert.deepEqual(fifth.live.all().map(w => w.title), ["Kiln schedule"]);
    } finally { fifth.stop(); }
  } finally { mock.timers.reset(); g.localStorage = before; }
});
