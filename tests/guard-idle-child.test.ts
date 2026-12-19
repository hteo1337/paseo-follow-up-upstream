import test from "node:test";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { SessionGuard, type GuardPause } from "../server/session-guard";
import { PaseoGateway, type Agent, type Daemon, type withDaemon } from "../server/daemon";
import { DeliveryDeferred } from "../server/delivery";
import { batchSchema } from "../shared/model";
import { tasksFor } from "../server/tasks";
import { clock, workspace, pr, snapshot } from "./fixtures";
import { tempDir } from "./support/store-temp-dir";

// `a-guard-pause-holds-its-own-agent`: a Session Guard pause holds only the agent it names. 2026-12-16: an idle child
// paused at its account's limit held the whole workspace and a repair for a main agent running on another account.
async function setup(t: any) {
  const directory = await tempDir(t, "follow-guard-child-");
  const guard = new SessionGuard(directory, () => clock);
  const w = workspace({ prs: [pr({ snapshot: snapshot({ conflict: true }) })] });
  const main = { id: w.mainAgentId, workspaceId: w.id, labels: {}, status: "idle", pendingPermissions: [] } as unknown as Agent;
  const child = { ...main, id: "child-otter" } as Agent;
  const agents = [main, child]; const sends: [string, string][] = [];
  const client = {
    fetchAgent: async (id: string) => ({ agent: agents.find(a => a.id === id) }),
    fetchAgents: async () => ({ entries: agents.map(agent => ({ agent })), pageInfo: { hasMore: false } }),
    fetchWorkspaces: async () => ({ entries: [{ id: w.id, labels: [] }], pageInfo: { hasMore: false } }),
    listProviderSubagents: async () => ({ subagents: [] }),
    sendMessage: async (id: string, text: string) => { sends.push([id, text]); },
  } as unknown as Daemon;
  const gateway = new PaseoGateway((async work => work(client)) as typeof withDaemon, guard, async () => false);
  const batch = batchSchema.parse({ id: "batch-heron", tasks: tasksFor(w, clock), state: "sending", createdAt: new Date(clock).toISOString(), sentAt: null, settledAt: null, messageId: "message-heron", attempts: 1, result: "", recipientAgentId: main.id });
  const pause = (patch: Partial<GuardPause>): GuardPause => ({ id: "pause-lark", agentId: child.id, workspaceId: w.id, phase: "waiting", turnId: null, pausedAt: new Date(clock).toISOString(), settledAt: null, ...patch });
  const save = (pauses: GuardPause[]) => writeFile(join(directory, "state.json"), JSON.stringify({ version: 1, pauses: pauses.map(p => ({ roomElsewhere: true, ...p })) }));
  return { w, main, child, gateway, batch, sends, pause, save };
}

test("an idle child's pause holds neither the workspace nor a repair to the main agent", async t => {
  const f = await setup(t); await f.save([f.pause({ idle: true, turnId: null })]);
  const runtime = await f.gateway.observe(f.w, true);
  assert.ok(!runtime.guarded); assert.equal(runtime.mainBusy, null); assert.equal(runtime.reason, null);
  assert.equal(runtime.busy, false, "an idle session stopped no work");
  await f.gateway.send(f.w, f.batch, "Repair the conflict"); assert.deepEqual(f.sends, [[f.main.id, "Repair the conflict"]]);
  await assert.rejects(f.gateway.deliverTo({ workspaceId: f.w.id, recipients: [f.child.id] }, "Hello child", "message-wren"), DeliveryDeferred, "the child itself still waits");
});

test("the main agent's own pause still holds the workspace and its repair", async t => {
  const f = await setup(t); await f.save([f.pause({ agentId: f.main.id, idle: true })]);
  const runtime = await f.gateway.observe(f.w, true);
  assert.equal(runtime.guarded, true); assert.equal(runtime.mainBusy, "guard");
  await assert.rejects(f.gateway.send(f.w, f.batch, "Repair the conflict"), DeliveryDeferred); assert.equal(f.sends.length, 0);
});

test("a child paused mid-turn holds only deliveries to that child, and keeps the workspace busy for Done", async t => {
  const f = await setup(t); await f.save([f.pause({ turnId: "turn-finch" })]);
  const runtime = await f.gateway.observe(f.w, true);
  assert.ok(!runtime.guarded); assert.equal(runtime.mainBusy, null);
  assert.equal(runtime.backgroundBusy, true, "its stopped turn isn't finished work");
  await f.gateway.send(f.w, f.batch, "Repair the conflict");
  await assert.rejects(f.gateway.deliverTo({ workspaceId: f.w.id, recipients: [f.child.id] }, "Hello child", "message-wren"), DeliveryDeferred);
  await f.gateway.deliverTo({ workspaceId: f.w.id, recipients: [f.main.id] }, "Hello main", "message-robin");
  assert.deepEqual(f.sends.map(s => s[0]), [f.main.id, f.main.id]);
});
