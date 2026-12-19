// a-list-carries-live-work on the client: the Activity page's log (follow.log, or the store's own copy from an older
// worker) and two hosts in one fleet, one on a lite worker and one on an older worker that sends whole lists. Every name
// and number is invented.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { listEntry, listForm, type ListWorkspace } from "../shared/list";
import { boundHistory } from "../shared/history";
import { LOG_WORKSPACE_IDS_MAX } from "../shared/contracts";
import { buildHome, followUpLog, prChip } from "../shared/home";
import { FLEET_CONTRACT } from "../shared/sidebar-hosts";
import type { Workspace } from "../shared/model";
import { bigHistory } from "./support/big-history";
import { pr, snapshot, workspace } from "./fixtures";
import { bundleStores, fakeHost, settle } from "./client-stores";

register("./support/native/hooks.mjs", import.meta.url);
const { createFleetSources } = await import("../client/fleet");

const T0 = Date.parse("2026-01-01T10:00:00Z");
const SINCE = T0 - 86_400_000;
/** A workspace with a settled history: 40 completed repair messages and a stack of merged PRs. */
const busy = (id: string, title: string): Workspace => {
  const w = bigHistory({ questions: 12, batches: 40, open: 1 });
  const merged = (n: number, parent: string | null) => pr({ key: `example/app#${n}`, number: n, stack: "ledger", parent, snapshot: snapshot({ state: "MERGED", url: `https://github.com/example/app/pull/${n}`, title: `Ledger change ${n}` }) });
  return { ...w, id, title, mainAgentId: `agent-${id}`, prs: [merged(101, null), merged(102, "example/app#101"), merged(103, "example/app#102"), merged(90, null)] };
};
const whole = (w: Workspace) => listForm(boundHistory(w)) as ListWorkspace;

test("a-list-carries-live-work: the store reads the Activity log from follow.log, and from its own copy on an older worker", { timeout: 60_000 }, async () => {
  const stores = await bundleStores();
  const w = busy("wks_lantern", "Lantern repair");
  const lines = followUpLog([boundHistory(w)], SINCE);
  assert.ok(lines.length > 20, "the fixture has a log");
  // A lite worker: the list has no settled batches, and follow.log answers from the stored workspace.
  const lite = fakeHost(true, { "follow.log": { lines, more: false, error: null } });
  const a = stores.createLiveStore(lite.client as never) as unknown as { stop(): void; log(since: number): Promise<unknown[]> };
  // An older worker: no follow.log, and its whole list carries every batch.
  const old = fakeHost(true);
  const rpc = old.client.rpc as (c: { name: string }, i: unknown) => Promise<unknown>;
  // The plugin process's own words for a method it doesn't have (Paseo's plugin-process invoke).
  old.client.rpc = async (c: { name: string }, i: unknown) => { if (c.name === "follow.log") throw new Error("Unknown RPC method: follow.log"); return rpc(c, i); };
  const b = stores.createLiveStore(old.client as never) as unknown as { stop(): void; all(): unknown[]; log(since: number, ids?: string[]): Promise<unknown[]> };
  // A current worker that is slow or failing: the read fails, it never answers from the list (which holds only some lines).
  const slow = fakeHost(true);
  const slowRpc = slow.client.rpc as (c: { name: string }, i: unknown) => Promise<unknown>;
  slow.client.rpc = async (c: { name: string }, i: unknown) => { if (c.name === "follow.log") throw new Error("Request timed out: follow.log"); return slowRpc(c, i); };
  const s = stores.createLiveStore(slow.client as never) as unknown as { stop(): void; log(since: number): Promise<unknown[]> };
  try {
    await settle();
    lite.push("follow.workspaces-feed", { revision: 1, full: true, workspaces: [listEntry(w)], removed: [], error: null });
    slow.push("follow.workspaces-feed", { revision: 1, full: true, workspaces: [listEntry(w)], removed: [], error: null });
    old.push("follow.workspaces-feed", { full: true, workspaces: [whole(w)], removed: [], error: null });
    await settle();
    assert.deepEqual(await a.log(SINCE), lines, "follow.log's lines");
    // Past LOG_WORKSPACE_IDS_MAX ids the call carries none (its schema would refuse it) and the store filters the reply.
    const sent: unknown[] = [];
    const liteRpc = lite.client.rpc as (c: { name: string }, i: unknown) => Promise<unknown>;
    lite.client.rpc = async (c: { name: string }, i: unknown) => { if (c.name === "follow.log") sent.push(i); return liteRpc(c, i); };
    const many = [...Array.from({ length: LOG_WORKSPACE_IDS_MAX }, (_, i) => `wks_other${i}`), "wks_lantern"];
    assert.deepEqual(await (a as unknown as { log(since: number, ids: string[]): Promise<unknown[]> }).log(SINCE, many), lines, "the store filters by every id");
    assert.deepEqual(await (a as unknown as { log(since: number, ids: string[]): Promise<unknown[]> }).log(SINCE, [...many.slice(0, -1), "wks_x"]), [], "and drops what Home doesn't show");
    assert.ok(sent.every(i => !(i as { workspaceIds?: unknown }).workspaceIds), "no ids past the cap");
    lite.client.rpc = liteRpc as never;
    assert.ok(followUpLog([listEntry(w) as ListWorkspace], SINCE).length < lines.length, "the lite list alone holds only some of them");
    assert.equal(b.all().length, 1);
    assert.deepEqual(await b.log(SINCE), lines, "the older worker's whole list gives the same lines");
    assert.deepEqual(await b.log(SINCE, ["wks_other"]), [], "Home's filters apply to the fallback too");
    await assert.rejects(s.log(SINCE), /timed out/, "a timeout is a failure, not the list's partial log");
  } finally { a.stop(); b.stop(); s.stop(); }
});

type Lite = { id: string; name: string; project: string | null; activityAt: string | null };
function copy(key: string, hostId: string, entries: ListWorkspace[], log?: (since: number, ids?: readonly string[]) => Promise<{ workspaceId: string }[]>) {
  const store = { subscribe: () => () => undefined, version: () => 0 };
  const ws: Lite[] = entries.map(e => ({ id: e.id, name: e.title, project: "acme", activityAt: null }));
  const live = { ...store, all: () => entries, archived: () => [], get: (id: string) => entries.find(e => e.id === id), refresh() {}, nudge() {}, resync() {}, revisionOf: () => undefined, ...(log ? { log } : {}) };
  const sources = {
    paseo: { ...store, all: () => ws, get: (id: string) => ws.find(w => w.id === id), stop: async () => undefined },
    live,
    inbox: { ...store, enabled: () => true, rows: () => [], subagents: () => ({}), overseer: () => null },
    extras: { ...store, context: () => [], agentActivity: () => null, questionAction: async () => ({}), askContext: async () => ({}) },
  };
  return { key, contract: FLEET_CONTRACT, hostId, label: hostId, online: true, sources: sources as never, rpc: (async () => ({})) as never, paseo: {} as never, openView() {}, dockSide() {} };
}

test("a-list-carries-live-work: two hosts, a lite worker and an older one, draw one Home and one Activity log", async () => {
  const alphaWs = [busy("wks_a1", "Lantern repair"), { ...workspace({ id: "wks_a2", title: "Harbor map", mainAgentId: "agent-a2" }) }];
  const betaWs = [busy("wks_b1", "Orchard survey")];
  const alphaLines = followUpLog(alphaWs.map(w => boundHistory(w)), SINCE);
  // alpha runs this version (lite list, follow.log); beta an older Follow-up (whole list, no log()).
  // A worker filters by the ids it's given (index.server.ts follow.log) before its line cap.
  const alpha = copy("copy-alpha", "srv-alpha", alphaWs.map(w => listEntry(w) as ListWorkspace), async (_since, ids) => alphaLines.filter(l => !ids || ids.includes(l.workspaceId)));
  const beta = copy("copy-beta", "srv-beta", betaWs.map(whole));
  const hosts = [{ serverId: "srv-alpha", label: "dev-box", status: "online" }, { serverId: "srv-beta", label: "build-box", status: "online" }];
  const fleet = createFleetSources(alpha as never, [alpha, beta] as never, hosts as never, []);
  const now = T0 + 60_000;
  const draw = (es: readonly ListWorkspace[]) => JSON.parse(JSON.stringify(buildHome({ rows: [], tracked: es as ListWorkspace[], paseo: es.map(e => ({ id: e.id, name: e.title })) as never, now }), (_k, v) => v instanceof Map ? [...v.entries()] : v));
  const everyWhole = [...alphaWs, ...betaWs].map(whole);
  assert.deepEqual(draw(fleet.live.all() as ListWorkspace[]), draw(everyWhole), "the fleet's Home is the one whole lists draw");
  for (const w of everyWhole) assert.deepEqual(prChip(fleet.live.get(w.id) as ListWorkspace), prChip(w), `${w.id}: its chip`);
  const merged = await (fleet.live as unknown as { log(since: number): Promise<{ key: string; workspaceId: string }[]> }).log(SINCE);
  const expected = followUpLog([...alphaWs, ...betaWs].map(w => boundHistory(w)), SINCE);
  assert.deepEqual(merged.map(l => l.key), expected.map(l => l.key), "both hosts' lines, newest first");
  assert.ok(merged.some(l => l.workspaceId === "wks_b1") && merged.some(l => l.workspaceId === "wks_a1"));
  // Home's filters go to every host, so each worker cuts its lines after them.
  const only = await (fleet.live as unknown as { log(since: number, ids: string[]): Promise<{ workspaceId: string }[]> }).log(SINCE, ["wks_b1"]);
  assert.ok(only.length > 0 && only.every(l => l.workspaceId === "wks_b1"), "only the filtered workspaces' lines");
});

test("a-list-carries-live-work: one hung or failing host never blocks the Activity log of the others", async t => {
  const { LOG_HOST_TIMEOUT_MS } = await import("../client/fleet");
  const alphaWs = [busy("wks_a1", "Lantern repair")];
  const alphaLines = followUpLog(alphaWs.map(w => boundHistory(w)), SINCE);
  const alpha = copy("copy-alpha", "srv-alpha", alphaWs.map(w => listEntry(w) as ListWorkspace), async () => alphaLines);
  const hung = copy("copy-hung", "srv-hung", [listEntry(busy("wks_h1", "Quarry log")) as ListWorkspace], () => new Promise<{ workspaceId: string }[]>(() => undefined));
  const broken = copy("copy-broken", "srv-broken", [listEntry(busy("wks_x1", "Mill notes")) as ListWorkspace], async () => { throw new Error("socket closed"); });
  const hosts = ["srv-alpha", "srv-hung", "srv-broken"].map((serverId, i) => ({ serverId, label: `box-${i}`, status: "online" }));
  const fleet = createFleetSources(alpha as never, [alpha, hung, broken] as never, hosts as never, []);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const read = (fleet.live as unknown as { log(since: number): Promise<{ key: string }[]> }).log(SINCE);
  for (let i = 0; i < 5; i++) await Promise.resolve();
  t.mock.timers.tick(LOG_HOST_TIMEOUT_MS);
  assert.deepEqual((await read).map(l => l.key), alphaLines.map(l => l.key), "the host that answered shows; the hung one timed out, the broken one failed");
  // Every host failing is a failed read, never an empty log.
  const none = createFleetSources(broken as never, [broken] as never, hosts.slice(2) as never, []);
  await assert.rejects((none.live as unknown as { log(since: number): Promise<unknown[]> }).log(SINCE), /socket closed/);
  // A host known to be offline isn't asked at all: the read answers at once, without its timeout.
  let asked = 0;
  const away = { ...copy("copy-away", "srv-away", [listEntry(busy("wks_w1", "Weir survey")) as ListWorkspace], () => { asked++; return new Promise<{ workspaceId: string }[]>(() => undefined); }), online: false };
  const mixed = createFleetSources(alpha as never, [alpha, away] as never, [{ serverId: "srv-alpha", label: "box-0", status: "online" }, { serverId: "srv-away", label: "box-9", status: "offline" }] as never, []);
  let done = false;
  const quick = (mixed.live as unknown as { log(since: number): Promise<{ key: string }[]> }).log(SINCE).then(r => { done = true; return r; });
  for (let i = 0; i < 10; i++) await Promise.resolve();
  assert.equal(asked, 0, "the offline host isn't asked");
  assert.ok(done, "no wait on the offline host");
  assert.deepEqual((await quick).map(l => l.key), alphaLines.map(l => l.key));
});
