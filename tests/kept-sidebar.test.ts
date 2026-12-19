import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { buildHome, type HomeModel } from "../shared/home";
import { listEntry } from "../shared/list";
import { decodeLastKnown, encodeLastKnown, LAST_KNOWN_PREFIX } from "../shared/last-known";
import { KEPT_SIDEBAR_MAX_WAIT_MS, keptModel, keptSidebar, keptSidebarSchema, sidebarModel } from "../shared/kept-sidebar";
import { rowTarget } from "../shared/row-target";
import { bundleStores, fakeHost, settle } from "./client-stores";
import { workspace } from "./fixtures";

/**
 * a-phone-open-draws-the-last-sidebar (invariant 873): the sidebar view keeps the rows it drew (not the 2.3 MB of inputs
 * behind them) and draws them on the next open until the stores behind the live model have each heard from the worker.
 */
const NOW = Date.parse("2026-11-20T09:00:00Z");
const tracked = [
  workspace({ id: "w1", title: "Lantern repair", questions: [{ id: "q1", text: "Pick the lantern colour", options: [], askedAt: new Date(NOW - 60_000).toISOString() } as never] }),
  workspace({ id: "w2", title: "Harbor map" }),
  workspace({ id: "w3", title: "Kiln schedule", prs: [] }),
].map(listEntry);
const built = (): HomeModel => buildHome({ rows: [], tracked: tracked as never, paseo: [], now: NOW });
const keys = (m: HomeModel) => m.groups.flatMap(g => g.items.map(s => s.key));

test("the kept model reads back as the same rows, in the same order, with the ids a tap needs", () => {
  const m = built();
  assert.ok(keys(m).length >= 3, "the fixture draws rows");
  const text = encodeLastKnown(keptSidebar(m, "2.9.0"), NOW)!;
  const back = keptModel(decodeLastKnown(text, keptSidebarSchema("2.9.0"), NOW + 1_000));
  assert.ok(back);
  // JSON drops keys whose value is undefined; a row draws the same either way. Anything else (a Date, a Map) would differ.
  const defined = (v: unknown): unknown => Array.isArray(v) ? v.map(defined) : v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, defined(x)])) : v;
  assert.deepEqual(back.groups, defined(m.groups), "every row as drawn, no reorder");
  assert.deepEqual(keys(back), keys(m));
  assert.equal(back.needs, m.needs, "the count the strip shows");
  for (const s of m.groups.flatMap(g => g.items)) {
    const kept: { workspaceId: string | null; agentId: string | null } = back.byKey.get(s.key)!;
    assert.equal(kept.workspaceId, s.workspaceId); assert.equal(kept.agentId, s.agentId);
    assert.deepEqual(rowTarget(s.key, k => back.byKey.has(k)), { kind: "row", key: s.key }, "a tap on a kept row opens that row, never 'gone'");
  }
  assert.ok(text.length < 20_000, `small: ${text.length} chars for ${keys(m).length} rows`);
});

test("a kept model from another version is never drawn", () => {
  const text = encodeLastKnown(keptSidebar(built(), "2.9.0"), NOW)!;
  assert.equal(decodeLastKnown(text, keptSidebarSchema("2.9.1"), NOW), null);
  assert.ok(decodeLastKnown(text, keptSidebarSchema("2.9.0"), NOW));
});

test("a damaged kept model is dropped silently at read time", () => {
  const good = keptSidebar(built(), "2.9.0");
  const damaged = [
    { ...good, model: { ...good.model, groups: [{ ...good.model.groups[0]!, items: [{ ...good.model.groups[0]!.items[0]!, key: "" }] }] } },
    { ...good, model: { ...good.model, groups: [{ ...good.model.groups[0]!, items: [{ ...good.model.groups[0]!.items[0]!, group: "nowhere" }] }] } },
    { ...good, model: { ...good.model, groups: "rows" } },
    { ...good, model: undefined },
  ];
  for (const d of damaged) assert.equal(decodeLastKnown(encodeLastKnown(d, NOW), keptSidebarSchema("2.9.0"), NOW), null);
  assert.equal(keptModel(null), null);
});

test("the kept model draws until every store is filled, then the live one in one swap; a feed that never answers can't hold it", () => {
  const kept = built(), live = buildHome({ rows: [], tracked: [], paseo: [], now: NOW });
  assert.deepEqual(sidebarModel({ built: live, kept, filled: false, waitedOut: false }), { model: kept, kept: true });
  assert.deepEqual(sidebarModel({ built: live, kept, filled: true, waitedOut: false }), { model: live, kept: false });
  assert.deepEqual(sidebarModel({ built: live, kept, filled: false, waitedOut: true }), { model: live, kept: false }, `after ${KEPT_SIDEBAR_MAX_WAIT_MS} ms`);
  assert.deepEqual(sidebarModel({ built: live, kept: null, filled: false, waitedOut: false }), { model: live, kept: false }, "nothing kept: as before");
});

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return { get length() { return m.size; }, key: i => [...m.keys()][i] ?? null, getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, clear: () => m.clear() };
}

test("stores are filled only by the worker's and Paseo's answers, never by what the last client kept; the sidebar record survives a new tab", { timeout: 60_000 }, async () => {
  const stores = await bundleStores();
  const g = globalThis as { sessionStorage?: Storage; localStorage?: Storage };
  const before = { session: g.sessionStorage, local: g.localStorage };
  g.sessionStorage = memoryStorage(); g.localStorage = memoryStorage();
  mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: NOW });
  const paseoList = (gate: Promise<void>) => ({ subscribe: () => () => undefined, list: async () => { await gate; return { entries: [{ id: "w1", title: "Lantern repair", name: "Lantern repair", projectDisplayName: "Orchard", activityAt: null }], pageInfo: { nextCursor: null }, subscription: { release: async () => undefined } }; } });
  const start = (gate: Promise<void>) => {
    const host = fakeHost(true);
    const client = { ...host.client, paseo: { ...(host.client.paseo as object), workspaces: paseoList(gate) } } as never;
    const end = stores.startLastKnownClient(); const off = stores.registerKeptSidebar();
    const live = stores.createLiveStore(client) as unknown as { stop(): void; subscribe(l: () => void): () => void };
    const inbox = stores.createInboxStore(client) as unknown as { stop(): void; subscribe(l: () => void): () => void };
    const paseo = stores.createPaseoWorkspaces(client) as unknown as { stop(): Promise<void>; subscribe(l: () => void): () => void; adopt(state: unknown): () => void };
    // A mounted surface hands Paseo's client state over (paseo-lists-come-from-the-host): Paseo's answer for the list.
    void gate.then(() => paseo.adopt({ subscribe: () => () => undefined, getSnapshot: () => ({ workspaces: [{ id: "w1", title: "Lantern repair", name: "Lantern repair" }] }) }));
    const sources = { live, inbox, paseo, extras: {} };
    return { host, sources, stop: async () => { stores.keepLastKnown(); live.stop(); inbox.stop(); await paseo.stop(); off(); end(); } };
  };
  try {
    stores.clearLastKnown(); stores.resetKeptSidebar();
    const first = start(Promise.resolve());
    await settle();
    first.host.push("follow.workspaces-feed", { revision: 4, full: true, workspaces: tracked, removed: [], error: null });
    first.host.push("follow.inbox-feed", { etag: "e7", enabled: true, rows: [], unsorted: null, firstRun: false, batchUndo: null, signOffs: 0, error: null, overseer: null });
    mock.timers.tick(100); await settle();
    assert.equal(stores.storesFilled(first.sources), true, "filled once the worker and Paseo answered");
    stores.noteBuiltSidebar(built());
    await first.stop();
    assert.ok(g.localStorage.getItem(LAST_KNOWN_PREFIX + "sidebar"), "the sidebar record is kept in persistent storage");

    // A new tab: fresh sessionStorage. Every store draws what was kept, yet none counts as filled.
    g.sessionStorage = memoryStorage();
    let answer!: () => void;
    const second = start(new Promise<void>(r => { answer = r; }));
    try {
      assert.ok(decodeLastKnown(g.localStorage.getItem(LAST_KNOWN_PREFIX + "sidebar"), keptSidebarSchema(JSON.parse(g.localStorage.getItem(LAST_KNOWN_PREFIX + "sidebar")!).value.version), NOW), "the kept rows read back in the new tab");
      assert.equal(stores.storesFilled(second.sources), false, "kept records never fill a store");
      second.host.push("follow.workspaces-feed", { revision: 5, full: true, workspaces: tracked, removed: [], error: null });
      mock.timers.tick(100); await settle();
      assert.equal(stores.storesFilled(second.sources), false, "half the stores answered: the kept rows stay (no half-built list)");
      second.host.push("follow.inbox-feed", { etag: "e8", enabled: true, rows: [], unsorted: null, firstRun: false, batchUndo: null, signOffs: 0, error: null, overseer: null });
      answer(); mock.timers.tick(100); await settle();
      assert.equal(stores.storesFilled(second.sources), true, "all answered: the live model takes over");
    } finally { await second.stop(); }
  } finally { mock.timers.reset(); g.sessionStorage = before.session; g.localStorage = before.local; }
});
