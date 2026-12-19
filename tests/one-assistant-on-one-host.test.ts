// one-assistant-on-one-host (AGENTS.md invariant 478). 2026-12-14, the developer: a teammate runs Follow-up on a laptop
// and a VM, and each host ran its own Assistant, daily message, Compass reads, ranker and PR statistics. Q287 = A: one
// Assistant, on one host, named with its host; that host alone runs the one-host jobs; the app (the only thing that
// sees every host) chooses it, tells every copy, routes the one-host RPCs there and carries the other hosts' rows to
// it. No Move. Every id and label here is invented (dev-box, laptop, acme/app).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { tempDir, trackPersistence } from "./support/store-temp-dir";
import {
  ASSISTANT_FLEET_CONTRACT, assistantMeta, chooseAssistantHost, needsTelling, ONE_HOST_RPCS, OUTBOX_MAX, OUTBOX_MAX_AGE_MS, runsOneHostJobs, splitOutbox, withHostRows,
  type FleetFacts, type FleetRecord, type HostCandidate,
} from "../shared/assistant-host";
import type { WorkstreamRow } from "../shared/overseer";
import { FleetStore } from "../server/fleet";
import { Overseer, type OverseerPaseo } from "../server/overseer";
import { assistantRpc, resetAssistantHost, settleAssistantHost, runCourier, type AssistantCopy } from "../client/assistant-host";
import { routed } from "../client/fleet";
import * as contracts from "../shared/contracts";
import type { State } from "../shared/model";
import { workspace } from "./fixtures";

const NOW = Date.parse("2026-12-15T09:00:00.000Z");
const facts = (patch: Partial<FleetFacts> = {}): FleetFacts => ({ contract: ASSISTANT_FLEET_CONTRACT, assistant: null, sourcesSetUp: false, tracked: 0, fleet: null, retired: null, ...patch });
const host = (hostId: string, label: string, f: FleetFacts | null, patch: Partial<HostCandidate> = {}): HostCandidate => ({ hostId, label, online: true, hasCopy: true, facts: f, ...patch });
const record = (assistantHost: string, here: string, at = NOW - 3600_000): FleetRecord => ({ assistantHost, assistantLabel: assistantHost === "srv-dev" ? "dev-box" : "laptop", here, hosts: [{ id: "srv-dev", label: "dev-box" }, { id: "srv-lap", label: "laptop" }], at });
const ws = (id: string, patch: Partial<WorkstreamRow> = {}): WorkstreamRow => ({ workspaceId: id, title: `Workspace ${id}`, project: "acme/app", branch: null, group: "quiet", agentId: `agent-${id}`, agentStatus: "idle", prs: [], ask: null, askKind: null, activity: null, activityAt: null, priority: null, keys: [], dormant: false, ...patch });

// ---------- the choice ----------

test("one host with Follow-up: no choice, nothing changes", () => {
  assert.equal(chooseAssistantHost([host("srv-dev", "dev-box", facts({ tracked: 3 }))]), null);
  assert.equal(chooseAssistantHost([host("srv-dev", "dev-box", facts()), host("srv-lap", "laptop", null, { hasCopy: false })]), null, "a host without Follow-up doesn't count");
});

test("two Assistants meet: the one whose sources are set up stays, the other steps aside", () => {
  const c = chooseAssistantHost([
    host("srv-dev", "dev-box", facts({ assistant: { agentId: "ov-d", workspaceId: "w-d", startedAt: "2026-12-10T00:00:00Z" }, sourcesSetUp: true })),
    host("srv-lap", "laptop", facts({ assistant: { agentId: "ov-l", workspaceId: "w-l", startedAt: "2026-12-01T00:00:00Z" } })),
  ])!;
  assert.deepEqual([c.hostId, c.why, c.retire], ["srv-dev", "sources", ["srv-lap"]]);
});

test("two Assistants, neither with sources: the one started first (the longer conversation) stays", () => {
  const c = chooseAssistantHost([
    host("srv-dev", "dev-box", facts({ assistant: { agentId: "ov-d", workspaceId: "w-d", startedAt: "2026-12-10T00:00:00Z" } })),
    host("srv-lap", "laptop", facts({ assistant: { agentId: "ov-l", workspaceId: "w-l", startedAt: "2026-12-01T00:00:00Z" } })),
  ])!;
  assert.deepEqual([c.hostId, c.why, c.retire], ["srv-lap", "conversation", ["srv-dev"]]);
});

test("a fresh fleet: the host with most tracked workspaces", () => {
  const c = chooseAssistantHost([host("srv-dev", "dev-box", facts({ tracked: 12 })), host("srv-lap", "laptop", facts({ tracked: 3, sourcesSetUp: true }))])!;
  assert.deepEqual([c.hostId, c.why, c.retire], ["srv-dev", "workspaces", []]);
});

test("the choice is kept while its host has Follow-up, even asleep: nothing takes over on its own", () => {
  const told = facts({ fleet: record("srv-lap", "srv-dev"), tracked: 40 });
  const asleep = chooseAssistantHost([host("srv-dev", "dev-box", told), host("srv-lap", "laptop", null, { online: false })])!;
  assert.deepEqual([asleep.hostId, asleep.why], ["srv-lap", "kept"], "an offline laptop keeps it");
});

test("the Assistant's host loses Follow-up: the next host takes it, and says so once (edge 21)", () => {
  const told = facts({ fleet: record("srv-lap", "srv-dev"), tracked: 4 });
  const c = chooseAssistantHost([host("srv-dev", "dev-box", told), host("srv-lap", "laptop", null, { hasCopy: false }), host("srv-spare", "spare-box", facts({ tracked: 1 }))])!;
  assert.equal(c.hostId, "srv-dev");
  assert.deepEqual(c.replaced, { hostId: "srv-lap", label: "laptop" });
});

test("a copy still loading (online, no facts yet) holds the choice back: it may hold the Assistant", () => {
  assert.equal(chooseAssistantHost([host("srv-dev", "dev-box", facts({ tracked: 9 })), host("srv-lap", "laptop", null)]), null);
});

test("a copy is told once, again when the choice or the hosts change, and daily", () => {
  const choice = { hostId: "srv-dev", hosts: record("srv-dev", "srv-lap").hosts };
  assert.equal(needsTelling(facts(), choice, NOW), true, "never told");
  assert.equal(needsTelling(facts({ fleet: record("srv-dev", "srv-lap") }), choice, NOW), false);
  assert.equal(needsTelling(facts({ fleet: record("srv-lap", "srv-lap") }), choice, NOW), true, "another host");
  assert.equal(needsTelling(facts({ fleet: record("srv-dev", "srv-lap", NOW - 25 * 3600_000) }), choice, NOW), true, "a day old");
  assert.equal(needsTelling(facts({ contract: 0 }), choice, NOW), false, "an older copy is never asked to step aside");
  assert.equal(runsOneHostJobs(null), true, "never told: everything runs here");
  assert.equal(runsOneHostJobs(record("srv-dev", "srv-dev")), true);
  assert.equal(runsOneHostJobs(record("srv-dev", "srv-lap")), false);
});

// ---------- the worker ----------

test("the worker: a host told it isn't the Assistant's runs no one-host jobs; rows from the others carry their host", async t => {
  const dir = await tempDir(t, "fleet-");
  const store = trackPersistence(dir, new FleetStore({ directory: dir, now: () => NOW }));
  assert.equal(store.runsHere(), true);
  await store.set(record("srv-dev", "srv-lap"));
  assert.equal(store.runsHere(), false);
  await store.set(record("srv-dev", "srv-dev"));
  assert.equal(store.runsHere(), true);
  await store.setRows([{ hostId: "srv-lap", label: "laptop", at: NOW - 60_000, rows: [ws("l1", { agentId: "agent-l1", ask: "Merge?" })] }]);
  const merged = store.merged([ws("d1")]);
  assert.deepEqual(merged.map(r => [r.workspaceId, (r as { host?: string }).host]), [["d1", "dev-box"], ["l1", "laptop"]]);
  assert.equal(store.hostOfAgent("agent-l1")?.label, "laptop");
  assert.equal(store.hostOfAgent("agent-d1"), null);
  // A restart reads it all back.
  await store.flush();
  const again = trackPersistence(dir, new FleetStore({ directory: dir, now: () => NOW }));
  await again.load();
  assert.equal(again.runsHere(), true);
  assert.equal(again.hostRows()[0].rows[0].workspaceId, "l1");
});

test("a send queued for another host goes out through the app; one older than a day is dropped and reported (edge 34)", async t => {
  let now = NOW;
  const dir = await tempDir(t, "fleet-outbox-");
  const store = trackPersistence(dir, new FleetStore({ directory: dir, now: () => now }));
  await store.set(record("srv-dev", "srv-dev"));
  const a = await store.queue({ hostId: "srv-lap", label: "laptop" }, "agent-l1", "Use option B", "developer");
  assert.deepEqual((await store.due()).map(i => i.id), [a.id]);
  await store.ack([a.id]);
  assert.deepEqual(await store.due(), []);
  await store.queue({ hostId: "srv-lap", label: "laptop" }, "agent-l1", "Rebase it");
  now += OUTBOX_MAX_AGE_MS + 1;
  assert.deepEqual(await store.due(), [], "stale: never goes out");
  assert.equal(store.expired()[0].text, "Rebase it");
  assert.deepEqual(splitOutbox([{ id: "x", hostId: "h", hostLabel: "laptop", agentId: "a", text: "t", at: NOW }], NOW + 1000).due.length, 1);
});

test("the outbox holds at most OUTBOX_MAX sends and refuses the next with a reason; unchanged rows aren't rewritten", async t => {
  let now = NOW;
  const dir = await tempDir(t, "fleet-caps-");
  const store = trackPersistence(dir, new FleetStore({ directory: dir, now: () => now }));
  await store.set(record("srv-dev", "srv-dev"));
  for (let i = 0; i < OUTBOX_MAX; i++) await store.queue({ hostId: "srv-lap", label: "laptop" }, "agent-l1", `Send ${i}`);
  await assert.rejects(store.queue({ hostId: "srv-lap", label: "laptop" }, "agent-l1", "One more"), /open laptop so they go/);
  assert.equal(store.outbox().length, OUTBOX_MAX, "nothing queued is dropped to make room");
  const rows = [{ hostId: "srv-lap", label: "laptop", at: now, rows: [ws("l1")] }];
  await store.setRows(rows);
  await store.flush();
  const file = join(dir, "fleet-rows.json");
  const first = readFileSync(file, "utf8");
  now += 60_000;
  await store.setRows([{ ...rows[0], at: now }]);
  await store.flush();
  assert.equal(readFileSync(file, "utf8"), first, "the same rows a minute later: no write");
  await store.setRows([{ ...rows[0], at: now, rows: [ws("l1"), ws("l2")] }]);
  await store.flush();
  assert.notEqual(readFileSync(file, "utf8"), first, "changed rows are written");
});

test("the Assistant: workstreams name every host, a send to another host's agent is queued, and it never starts where it doesn't live", async t => {
  const dir = await tempDir(t, "fleet-overseer-");
  const queued: { host: string; agentId: string; text: string }[] = [];
  let away: string | null = null;
  const state: State = { version: 1, workspaces: [workspace({ id: "w1", title: "SCIM", mainAgentId: "a1" })] };
  const fleet = {
    elsewhere: () => away,
    merged: (rows: readonly WorkstreamRow[]) => withHostRows(rows, [{ hostId: "srv-lap", label: "laptop", at: NOW - 60_000, rows: [ws("l1", { agentId: "agent-l1" })] }], "dev-box"),
    hostOfAgent: (id: string) => id === "agent-l1" ? { hostId: "srv-lap", label: "laptop", at: NOW - 60_000, rows: [{ agentId: "agent-l1", ask: null }] } : null,
    queue: async (h: { hostId: string; label: string }, agentId: string, text: string) => { queued.push({ host: h.label, agentId, text }); return { id: "q1" }; },
  };
  const overseer = new Overseer({ directory: dir, store: { snapshot: async () => state }, inbox: { async list() { return { rows: [] }; }, async brief() { return null; }, async noteDelivery() {} },
    priorities: { read: async () => [] }, enabled: async () => true, now: () => NOW, tight: async () => false, provider: "demo/claude-opus-5-5", fleet,
    workspaces: async () => [{ id: "w1", name: "SCIM", project: "acme/app", projectId: "p", activityAt: null, branch: null }] });
  const agents: Record<string, { workspaceId: string }> = { a1: { workspaceId: "w1" } };
  const paseo: OverseerPaseo = {
    workspaces: { async create() { return { id: "w-ov", agents: { async create() { agents.ov = { workspaceId: "w-ov" }; return { id: "ov" }; } } }; }, ref: () => ({ refresh: async () => ({ archivedAt: null }) }) },
    agents: { ref: (id: string) => ({ refresh: async () => agents[id] ? { agent: { id, workspaceId: agents[id].workspaceId, status: "idle", archivedAt: null, activeTurn: null } } : null, send: async () => undefined, timeline: { refetch: async () => ({ entries: [] }) } }) },
  };
  await overseer.start(paseo);
  const rows = await overseer.act(paseo, "ov", "workstreams", {}) as { rows: (WorkstreamRow & { host?: string })[] };
  assert.deepEqual(rows.rows.map(r => r.host).sort(), ["dev-box", "laptop"]);
  assert.deepEqual((await overseer.ownWorkstreams()).map(r => r.workspaceId), ["w1"], "the courier carries only this host's own rows");
  const out = await overseer.act(paseo, "ov", "send_to_agent", { agentId: "agent-l1", text: "Use option B" }) as { queued: boolean; host: string; next: string };
  assert.equal(out.queued, true); assert.equal(out.host, "laptop"); assert.match(out.next, /Queued for laptop/);
  assert.equal(queued.length, 1);
  away = "laptop";
  await assert.rejects(overseer.ask(paseo, "hello"), /The Assistant runs on laptop/);
  assert.equal(await overseer.ensure(paseo), "off", "the periodic check never recreates it on a host that isn't its home");
});

// ---------- the app ----------

type Calls = { name: string; input: unknown }[];
function fakeCopy(hostId: string, label: string, f: FleetFacts, calls: Calls, extra: Record<string, (input: unknown) => unknown> = {}): AssistantCopy {
  const rpc = (async (contract: { name: string }, input: unknown) => {
    calls.push({ name: `${label}:${contract.name}`, input });
    if (contract.name === "follow.fleet-facts") return f;
    if (contract.name === "follow.set-fleet") return { runsHere: (input as FleetRecord).assistantHost === hostId, retired: !!f.assistant && (input as FleetRecord).assistantHost !== hostId };
    if (extra[contract.name]) return extra[contract.name](input);
    return {};
  }) as unknown as AssistantCopy["rpc"];
  return { hostId, label, online: true, key: `k-${hostId}`, rpc };
}

test("the app chooses, tells both copies, and routes the Assistant's RPCs to its host from any route", async t => {
  t.after(resetAssistantHost);
  resetAssistantHost();
  const calls: Calls = [];
  const dev = fakeCopy("srv-dev", "dev-box", facts({ tracked: 9, sourcesSetUp: true, assistant: { agentId: "ov-d", workspaceId: "w-d", startedAt: "2026-12-10T00:00:00Z" } }), calls);
  const lap = fakeCopy("srv-lap", "laptop", facts({ tracked: 2, assistant: { agentId: "ov-l", workspaceId: "w-l", startedAt: "2026-12-01T00:00:00Z" } }), calls);
  const all = [{ serverId: "srv-dev", label: "dev-box", status: "online" }, { serverId: "srv-lap", label: "laptop", status: "online" }];
  const choice = await settleAssistantHost(all, [dev, lap], NOW);
  assert.equal(choice?.hostId, "srv-dev");
  const told = calls.filter(c => c.name.endsWith("follow.set-fleet"));
  assert.deepEqual(told.map(c => [c.name.split(":")[0], (c.input as FleetRecord).here, (c.input as FleetRecord).assistantHost]).sort(), [["dev-box", "srv-dev", "srv-dev"], ["laptop", "srv-lap", "srv-dev"]]);
  assert.equal(assistantRpc(), dev.rpc);
  // A one-host RPC issued on laptop's route goes to dev-box; anything else stays local.
  const local: string[] = [];
  const brief = routed(contracts.dailyMessageRpc, async () => { local.push("daily"); return null; });
  await brief({});
  assert.deepEqual(local, []);
  assert.ok(calls.some(c => c.name === "dev-box:follow.daily-message"));
  const stayed: string[] = [];
  await routed(contracts.listRpc, async () => { stayed.push("list"); return null as never; })({} as never);
  assert.deepEqual(stayed, ["list"]);
  // Settled again: nothing to tell.
  calls.length = 0;
  await settleAssistantHost(all, [dev, lap], NOW + 1000);
  assert.equal(calls.filter(c => c.name.endsWith("follow.set-fleet")).length, 0);
});

test("the courier carries laptop's rows to dev-box and delivers dev-box's queued sends through laptop's own queue", async t => {
  t.after(resetAssistantHost);
  resetAssistantHost();
  const calls: Calls = [];
  const dev = fakeCopy("srv-dev", "dev-box", facts({ tracked: 9 }), calls, { "follow.fleet-rows": () => ({ outbox: [{ id: "q1", hostId: "srv-lap", hostLabel: "laptop", agentId: "agent-l1", text: "Use option B", at: NOW }] }) });
  const lap = fakeCopy("srv-lap", "laptop", facts({ tracked: 2 }), calls, { "follow.fleet-rows-out": () => ({ rows: [ws("l1")] }) });
  const all = [{ serverId: "srv-dev", label: "dev-box", status: "online" }, { serverId: "srv-lap", label: "laptop", status: "online" }];
  await settleAssistantHost(all, [dev, lap], NOW);
  calls.length = 0;
  await runCourier(NOW + 120_000);
  const names = calls.map(c => c.name);
  assert.deepEqual(names, ["laptop:follow.fleet-rows-out", "dev-box:follow.fleet-rows", "laptop:follow.fleet-deliver", "dev-box:follow.fleet-outbox-ack"]);
  assert.equal(((calls[1].input as { hosts: { label: string; rows: unknown[] }[] }).hosts[0].rows.length), 1);
  calls.length = 0;
  await runCourier(NOW + 150_000);
  assert.deepEqual(calls, [], "at most once a minute");
});

test("the panel names the Assistant's host only with two hosts or more", () => {
  assert.equal(assistantMeta("dev-box", "Claude · Opus 5.5"), "on dev-box · Claude · Opus 5.5");
  assert.equal(assistantMeta(null, "Claude · Opus 5.5"), "Claude · Opus 5.5");
});

// ---------- the guards ----------

const root = join(import.meta.dirname, "..");
const contractNames = new Map(Object.entries(contracts).flatMap(([k, v]) => (v && typeof v === "object" && typeof (v as { name?: unknown }).name === "string" ? [[k, (v as { name: string }).name]] : [])));

test("every one-host RPC is a real contract, and no client surface calls one through Paseo's plain useRpc", () => {
  const known = new Set(contractNames.values());
  for (const name of ONE_HOST_RPCS) assert.ok(known.has(name), `${name} is in ONE_HOST_RPCS but no contract has that name`);
  const oneHostConsts = [...contractNames].filter(([, n]) => ONE_HOST_RPCS.has(n)).map(([k]) => k);
  const files = [...readdirSync(join(root, "client")).map(f => join("client", f)), "index.client.tsx"].filter(f => /\.tsx?$/.test(f));
  const bad: string[] = [];
  for (const f of files) {
    const src = readFileSync(join(root, f), "utf8");
    for (const k of oneHostConsts) {
      if (new RegExp(`\\buseRpc\\(${k}\\)`).test(src)) bad.push(`${f}: useRpc(${k})`);
      // A copy's own extras (client/home-view.ts) call its own host; the merged sources take the Assistant's copy's.
      if (f !== "client/home-view.ts" && new RegExp(`\\.rpc\\(${k}\\b`).test(src)) bad.push(`${f}: .rpc(${k})`);
    }
  }
  assert.deepEqual(bad, [], "use useRoutedRpc (client/fleet.ts) so the call reaches the Assistant's host");
});

test("the worker gates every one-host job on oneHost()", () => {
  const src = readFileSync(join(root, "index.server.ts"), "utf8");
  for (const job of [/if \(overseer && oneHost\(\)\) \{ await overseer\.backstopDigest/, /if \(ranker && oneHost\(\)\) void ranker\.tick/, /if \(oneHost\(\) && await gate\("compass:read"\)\) \{\n\s+if \(linearQueue\)/, /if \(dailyMessages && oneHost\(\)\) void dailyMessages\.tick/, /if \(oneHost\(\)\) prStats\.tick\(\)/, /if \(!oneHost\(\)\) \{[^}]*\}\n\s+else if \([^\n]*gate\("prs:read"\)/]) {
    assert.match(src, job);
  }
});

test("an agent's turn is read from the host that owns it, live handle included (the Assistant from another host's route)", () => {
  const src = readFileSync(join(import.meta.dirname, "..", "client", "turn-view.tsx"), "utf8");
  assert.match(src, /const paseo = \(agentId \? ownerPaseoForAgent\(agentId\) : null\) \?\? mounted;/, "useTurn's live handle is the owner's");
  assert.match(src, /import \{[^}]*useRoutedRpc as useRpc[^}]*\} from "\.\/fleet";/, "and its saved read is routed");
});
