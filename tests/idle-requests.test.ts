import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Daemon, withDaemon } from "../server/daemon";
import { DaemonDirectory } from "../server/directory";
import { OutsideRuns } from "../server/outside-runs";
import { PluginList, PLUGIN_LIST_TTL_MS, type DaemonPluginRow } from "../server/plugin-list";
import { SendToPaseoSetup } from "../server/send-to-paseo";
import type { PluginRow } from "../shared/send-to-paseo";
import { TICK_MS } from "../shared/poll";
import { clock } from "./fixtures";

// Invariant 501, idle-daemon-reads-are-shared. 2026-12-15: test:scale's idle worker sat at its 2 requests/min budget
// (1.8, 2.0, then 2.4 on a client-only PR): plugin.list alone was ~1/min, because the Progress owner check read the
// plugin list itself once a minute and three more callers read it on their own.

/** Idle requests/min the worker may spend; test:scale's budget is 2, and idle must sit clearly under it. */
const IDLE_TARGET_PER_MIN = 1;
const WORKSPACES = 140;

function fakeDaemon() {
  const requests: Record<string, number> = {};
  const hit = (type: string) => { requests[type] = (requests[type] ?? 0) + 1; };
  const page = <T>(all: T[], cursor?: string) => { const from = Number(cursor ?? 0); const entries = all.slice(from, from + 100); const next = from + 100 < all.length ? String(from + 100) : null; return { entries, pageInfo: { hasMore: !!next, nextCursor: next } }; };
  const agents = Array.from({ length: WORKSPACES * 2 }, (_, i) => ({ agent: { id: `a${i}`, workspaceId: `w${i % WORKSPACES}`, status: "idle", labels: {} } }));
  const workspaces = Array.from({ length: WORKSPACES }, (_, i) => ({ id: `w${i}`, name: `Synthetic ${i}` }));
  const plugins: DaemonPluginRow[] = [{ id: "follow-up", enabled: true, status: "running", path: "/plugins/follow-up" }, { id: "progress", enabled: true, status: "running" }];
  const client = {
    fetchAgents: async (o: { page?: { cursor?: string } }) => { hit("fetch_agents_request"); return page(agents, o.page?.cursor); },
    fetchWorkspaces: async (o: { page?: { cursor?: string } }) => { hit("fetch_workspaces_request"); return page(workspaces, o.page?.cursor); },
    listProjects: async () => { hit("project.list.request"); return { projects: [] }; },
    listPlugins: async () => { hit("plugin.list.request"); return plugins; },
  } as unknown as Daemon;
  return { requests, connect: (async work => work(client)) as typeof withDaemon, client };
}

/** The worker's idle readers, wired as index.server.ts wires them. */
function idleWorker(connect: typeof withDaemon, now: () => number) {
  const directory = new DaemonDirectory(connect, now);
  const pluginList = new PluginList<DaemonPluginRow>(() => connect(async c => c.listPlugins ? await c.listPlugins() as DaemonPluginRow[] : null), now);
  const outsideRuns = new OutsideRuns("/nonexistent-home");
  outsideRuns.listPlugins = () => pluginList.read();
  const sendToPaseo = new SendToPaseoSetup({ listPlugins: fresh => pluginList.read(fresh ? { fresh: true } : { maxAgeMs: 10_000 }) as Promise<readonly PluginRow[] | null>, invoke: async () => null, install: null, enable: null, serverId: async () => null, now });
  return { directory, pluginList, outsideRuns, sendToPaseo };
}

test("idle-daemon-reads-are-shared: 30 idle minutes stay under 1 daemon request a minute, each kind read once per its window", async () => {
  const d = fakeDaemon(); let now = clock;
  const w = idleWorker(d.connect, () => now);
  // Start-up: the cold read every reader shares (the directory, Follow-up's own row).
  await w.directory.read(); await w.pluginList.read();
  for (const k of Object.keys(d.requests)) d.requests[k] = 0;
  const MINUTES = 30;
  for (let t = 0; t < MINUTES * 60_000; t += TICK_MS) {
    now += TICK_MS;
    // One engine tick: the directory read and, per workspace, the outside-run owner check (PaseoGateway.outsideRun).
    w.directory.tickStarted(); await w.directory.read();
    await Promise.all(Array.from({ length: WORKSPACES }, () => w.outsideRuns.refreshOwner(now)));
  }
  const perMin = Object.fromEntries(Object.entries(d.requests).map(([k, n]) => [k, n / MINUTES]));
  const total = Object.values(d.requests).reduce((a, b) => a + b, 0) / MINUTES;
  assert.ok(total <= IDLE_TARGET_PER_MIN, `idle requests/min ${total.toFixed(2)} over ${IDLE_TARGET_PER_MIN}: ${JSON.stringify(perMin)}`);
  assert.ok(d.requests["plugin.list.request"] <= Math.ceil(MINUTES * 60_000 / PLUGIN_LIST_TTL_MS), `plugin.list ${d.requests["plugin.list.request"]} in ${MINUTES} min`);
});

test("idle-daemon-reads-are-shared: every plugin-list reader shares one read", async () => {
  const d = fakeDaemon(); let now = clock;
  const w = idleWorker(d.connect, () => now);
  await Promise.all([w.pluginList.read(), w.outsideRuns.refreshOwner(now), w.sendToPaseo.view()]);
  assert.equal(d.requests["plugin.list.request"], 1, "concurrent readers join one read");
  now += 60_000;
  await w.outsideRuns.refreshOwner(now); await w.pluginList.read();
  assert.equal(d.requests["plugin.list.request"], 1, "inside the TTL every reader hits the cache");
  await w.sendToPaseo.view(true);
  assert.equal(d.requests["plugin.list.request"], 2, "Check again reads Paseo");
  now += PLUGIN_LIST_TTL_MS;
  await w.outsideRuns.refreshOwner(now);
  assert.equal(d.requests["plugin.list.request"], 3, "past the TTL the next reader reads once");
  assert.equal(w.outsideRuns.owner, "on");
});

test("idle-daemon-reads-are-shared: a failed read isn't cached, a late read never replaces a newer one", async () => {
  let now = clock; let fail = true; let n = 0;
  const list = new PluginList<DaemonPluginRow>(async () => { n++; if (fail) throw new Error("daemon away"); return [{ id: `p${n}` }]; }, () => now);
  await assert.rejects(list.read());
  fail = false;
  assert.deepEqual(await list.read(), [{ id: "p2" }]);
  // A slow read started first, a fresh one after it lands first: the cache keeps the fresh one's rows.
  let release!: () => void; const gate = new Promise<void>(r => { release = r; });
  const slow = new PluginList<DaemonPluginRow>(async () => { n++; const mine = n; if (mine === 3) await gate; return [{ id: `p${mine}` }]; }, () => now);
  const first = slow.read(); now += 1; const second = await slow.read({ fresh: true });
  release(); await first;
  assert.deepEqual(await slow.read(), second);
});

// A new idle poll must go through the one owner of its kind: the plugin list through PluginList (wired once in
// index.server.ts), agents, workspaces and projects through DaemonDirectory. Scans the worker's sources.
const OWNERS: Record<string, string[]> = {
  // The worker reads it in one place; OutsideRuns, SendToPaseoSetup and WorksWell call the seam index.server.ts points at it.
  listPlugins: ["index.server.ts:new PluginList", "server/outside-runs/index.ts:this.listPlugins()", "server/send-to-paseo.ts:this.deps.listPlugins(", "server/works-well.ts:this.deps.listPlugins("],
  fetchAgents: ["server/directory.ts"],
  fetchWorkspaces: ["server/directory.ts", "server/rename.ts"], // rename: the developer's Rename, an id lookup (invariant 12), never idle
  listProjects: ["server/directory.ts"],
};
function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) sources(p, out);
    else if (/\.(ts|mjs)$/.test(name) && !name.endsWith("-source.ts") && name !== "update-watchdog.mjs") out.push(p); // the watchdog is its own process
  }
  return out;
}
test("idle-daemon-reads-are-shared: daemon list reads live only in their one owner", () => {
  const strays: string[] = [];
  for (const file of ["index.server.ts", ...sources("server")]) {
    readFileSync(file, "utf8").split("\n").forEach((line, i) => {
      for (const [call, owners] of Object.entries(OWNERS)) {
        if (!new RegExp(`\\.${call}(\\?\\.)?\\(`).test(line)) continue;
        if (owners.some(o => { const at = o.indexOf(":"); const [f, marker] = at < 0 ? [o, ""] : [o.slice(0, at), o.slice(at + 1)]; return f === file && (!marker || line.includes(marker)); })) continue;
        strays.push(`${file}:${i + 1} ${call}`);
      }
    });
  }
  assert.deepEqual(strays, [], "read it through its owner (PluginList, DaemonDirectory) so idle reads stay shared");
});
