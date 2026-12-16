import test from "node:test";
import assert from "node:assert/strict";
import { act, create, createElement } from "./support/render";
import { until } from "./support/until";

/**
 * paseo-lists-come-from-the-host (invariant 881), through the rendered bridge: a surface inside the host's state
 * provider hands Paseo's workspaces over with no listing; one outside it (Paseo's hook throws there) draws nothing and
 * waits for another; only a host without `useWorkspaces` lists. 2026-12-16 harness, Paseo 0.21.3: the first build read
 * a hook Paseo doesn't export to plugins, took every host for an old one and listed 192 KB on each open.
 */

const stand = await import("./support/native/plugin-client.mjs" as string) as {
  refHost: { set(v: { hosts: unknown[]; workspaces: unknown[]; titles: Record<string, string>; outside?: boolean }): void };
  clientStateHost: { set(present: boolean): void };
};
const { createPaseoWorkspaces, HostWorkspaces } = await import("../client/home-data");

const refs = Array.from({ length: 6 }, (_, i) => ({ kind: "workspace", key: `srv_kiln:ws-${i}`, hostId: "srv_kiln", id: `ws-${i}`, name: `Lantern ${i}`, title: `Lantern ${i}`, projectDisplayName: "Orchard", branch: `fix/lantern-${i}` }));

function paseoClient() {
  const calls: { limit?: number; subscribe: boolean }[] = [];
  const list = async (o: { page?: { limit?: number }; subscribe?: object } = {}) => {
    calls.push({ limit: o.page?.limit, subscribe: !!o.subscribe });
    return { entries: refs.slice(0, o.page?.limit ?? refs.length), pageInfo: { nextCursor: null }, subscription: { release: async () => undefined } };
  };
  const client = { paseo: { workspaces: { subscribe: () => () => undefined, list, ref: () => ({ refresh: async () => null }) } } };
  return { client: client as never, whole: () => calls.filter(c => !c.subscribe).length, calls };
}
const tick = async () => { for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r)); };

test("paseo-lists-come-from-the-host: a surface inside the host's state hands its workspaces over, and nothing lists them", async () => {
  stand.clientStateHost.set(true);
  stand.refHost.set({ hosts: [], workspaces: refs, titles: {} });
  const h = paseoClient();
  const paseo = createPaseoWorkspaces(h.client);
  let r!: ReturnType<typeof create>;
  await act(async () => { r = create(createElement(HostWorkspaces, { paseo, hostId: "srv_kiln" })); });
  await act(async () => { await until(() => paseo.all().length === refs.length, "the host's workspaces handed over"); });
  assert.equal(h.whole(), 0, "no whole listing");
  assert.ok(h.calls.every(c => c.limit === 1), `only the one-row page: ${JSON.stringify(h.calls)}`);
  assert.deepEqual(paseo.all().map(w => w.id).sort(), refs.map(x => x.id));
  assert.equal(paseo.get("ws-3")?.branch, "fix/lantern-3", "the row draws from the host's snapshot");
  await act(async () => r.unmount());
  await paseo.stop();
});

test("paseo-lists-come-from-the-host: a surface outside the host's state provider waits; another surface hands it over", async () => {
  stand.clientStateHost.set(true);
  stand.refHost.set({ hosts: [], workspaces: refs, titles: {}, outside: true });
  const h = paseoClient();
  const paseo = createPaseoWorkspaces(h.client);
  let outside!: ReturnType<typeof create>;
  await act(async () => { outside = create(createElement(HostWorkspaces, { paseo })); });
  await act(async () => { await tick(); });
  assert.equal(h.whole(), 0, "Paseo's hook threw: the surface draws nothing and lists nothing");
  assert.equal(paseo.all().length, 1, "only the subscription's one-row page");
  stand.refHost.set({ hosts: [], workspaces: refs, titles: {} });
  let inside!: ReturnType<typeof create>;
  await act(async () => { inside = create(createElement(HostWorkspaces, { paseo })); });
  await act(async () => { await until(() => paseo.all().length === refs.length, "the inside surface's hand-over"); });
  assert.equal(h.whole(), 0);
  assert.equal(paseo.all().length, refs.length, "the surface inside the provider handed the workspaces over");
  await act(async () => { outside.unmount(); inside.unmount(); });
  await paseo.stop();
});

test("paseo-lists-come-from-the-host: only a host without useWorkspaces lists, once", async () => {
  stand.clientStateHost.set(false);
  try {
    const h = paseoClient();
    const paseo = createPaseoWorkspaces(h.client);
    let a!: ReturnType<typeof create>; let b!: ReturnType<typeof create>;
    await act(async () => { a = create(createElement(HostWorkspaces, { paseo })); b = create(createElement(HostWorkspaces, { paseo })); });
    await act(async () => { await until(() => paseo.all().length === refs.length, "the old host's listing"); await tick(); });
    assert.equal(h.whole(), 1, "one listing for the old host, however many surfaces mount");
    assert.equal(paseo.all().length, refs.length);
    await act(async () => { a.unmount(); b.unmount(); });
    await paseo.stop();
  } finally { stand.clientStateHost.set(true); }
});
