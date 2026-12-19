import test from "node:test";
import assert from "node:assert/strict";
import { testStore, tempDir } from "./support/store-temp-dir";
import { LOAD, handoffsWaiting, loadCounts, loadPhrase, loadSource } from "../shared/coordination";
import { loadLine } from "../shared/agent-text.mjs";
import { TurnLoad } from "../server/turn-load";
import { Inbox, type AgentInfo, type Directory } from "../server/inbox";
import type { Sources } from "../server/inbox-classifier";
import { keepParts, workspaceNow } from "../shared/now";
import { parseAgentSettings } from "../shared/agent-settings";
import { setAgentSettingRpc, agentStatusRpc, syncWorkspaceRpc } from "../shared/contracts";
import { featureById } from "../shared/features.mjs";
import type { Obligation } from "../shared/model";
import { workspace } from "./fixtures";

/**
 * the-main-agents-load-is-counted (docs/coordination.md section 3, step 3b). 2026-12-15: one orchestrator's turns were
 * nearly all other agents' reports, and nothing showed it. Follow-up counts the main agent's turns in the last hour by
 * what started them, from the inbox's own classification (no new read), and says so: workspace_status `load` (facts,
 * kept when Coordination tips is off), one advice line in sync_workspace's reply at most once an hour (tips only), and
 * one phrase on the main agent's line above the threshold. Nothing runs per tick.
 */
const T0 = Date.parse("2026-11-08T10:00:00.000Z");
const MIN = 60_000;

test("the-main-agents-load-is-counted: each sender is one source, and only the last hour counts", () => {
  assert.deepEqual(["tom", "agent", "follow-up", "schedule", "system", "session", "defer", "unknown"].map(loadSource),
    ["developer", "agents", "followUp", "followUp", "other", "other", "other", "other"]);
  const c = loadCounts([[T0 - 61 * MIN, "agents"], [T0 - 59 * MIN, "agents"], [T0 - MIN, "developer"], [T0, "followUp"]], T0);
  assert.deepEqual(c, { developer: 1, agents: 1, followUp: 1, other: 0, total: 3 });
});

test("the-main-agents-load-is-counted: the counter keeps an hour, drops an emptied agent, and advises once an hour", () => {
  let now = T0;
  const load = new TurnLoad(() => now);
  for (let i = 0; i < 14; i++) load.record("main", "agent", T0 + i * MIN);
  load.record("main", "tom", T0 + 15 * MIN);
  now = T0 + 20 * MIN;
  assert.deepEqual(load.counts("main"), { developer: 1, agents: 14, followUp: 0, other: 0, total: 15 });
  assert.equal(load.times("main")!.agents.length, 14);
  assert.equal(load.advise("main"), true); assert.equal(load.advise("main"), false, "once an hour");
  now = T0 + 81 * MIN; assert.equal(load.advise("main"), true, "an hour later, again");
  now = T0 + 200 * MIN;
  assert.equal(load.counts("main").total, 0); assert.equal(load.times("main"), null, "an hour with nothing: the agent is dropped");
  for (let i = 0; i < LOAD.cap + 50; i++) load.record("busy", "agent", now);
  assert.equal(load.counts("busy").total, LOAD.cap, "capped");
});

test("the-main-agents-load-is-counted: the inbox counts each root turn start by its sender, and its row carries the times above the threshold", async t => {
  const dir = await tempDir(t, "coordination-load-");
  let next = "";
  let now = T0;
  const info = (): AgentInfo => ({ id: "a1", workspaceId: "w1", parentAgentId: null, title: "Main", status: "running", archivedAt: null, updatedAt: new Date(T0).toISOString(), lastUserMessageAt: null, requiresAttention: false, attentionReason: null });
  const directory: Directory = {
    async agents() { return [info()]; }, async workspaces() { return [{ id: "w1", name: "Webhook signatures" }]; },
    async agent(id) { return id === "a1" ? info() : null; }, async tail() { return [{ type: "user_message", text: next }]; }, async clearAttention() {},
  };
  const none: Sources = { ledger: async () => [], defer: async () => false, session: async () => false, schedule: async () => false };
  const load = new TurnLoad(() => now);
  const inbox = testStore(Inbox, dir, { enabled: async () => ({ enable_inbox: true, enable_inbox_pr_closed: true }), directory, sources: none, guard: async () => null, graceMs: 5, now: () => now, load, loadThreshold: async () => 3 });
  await inbox.store.mutate(s => { s.importedAt = new Date(T0).toISOString(); s.primedAt = new Date(T0).toISOString(); });
  const fromAgent = '<paseo-system version="1" kind="agent-message" message-id="m" source-agent-id="helper" source-agent-title="Docs coordinator">\nDone with the guide.\n</paseo-system>';
  for (const [i, text] of [fromAgent, fromAgent, "Please also update the README.", fromAgent].entries()) { now = T0 + i * MIN; next = text; await inbox.turnStarted({ id: "a1", workspaceId: "w1" }, `t${i}`); }
  assert.deepEqual(load.counts("a1"), { developer: 1, agents: 3, followUp: 0, other: 0, total: 4 });
  await (inbox as unknown as { refreshDirectory(): Promise<void> }).refreshDirectory();
  const row = (await inbox.list()).rows.find(r => r.agentId === "a1")!;
  assert.deepEqual(row.load, { threshold: 3, agents: [T0, T0 + MIN, T0 + 3 * MIN], other: [T0 + 2 * MIN] });
  // The developer's phrase, on the main agent's line only, counted on the reader's clock.
  const w = workspace({ id: "w1", mainAgentId: "a1", contributorAgentIds: ["c1"], prs: [] });
  const lines = workspaceNow(w, [row, { ...row, agentId: "c1" }], T0 + 5 * MIN);
  assert.equal(lines.find(n => n.agentId === "a1")!.load, "4 messages in the last hour · 3 from agents");
  assert.equal(lines.find(n => n.agentId === "c1")!.load, undefined, "the main agent's line only");
  assert.equal(workspaceNow(w, [row], T0 + 61 * MIN + 1)[0]!.load, undefined, "the hour moved past them: the phrase leaves with no new read");
  // A reader whose clock runs behind the host (a phone, another device, a pinned harness page) still counts the host's
  // newest turns: a time ahead of the reader's clock counts as now, never as outside the hour.
  assert.equal(workspaceNow(w, [row], T0 - 10 * MIN)[0]!.load, "4 messages in the last hour · 3 from agents", "a reader behind the host's clock");
  now = T0 + 5 * MIN; const quiet = new TurnLoad(() => now); quiet.record("a1", "agent", now);
  assert.equal(loadPhrase(quiet.counts("a1"), 3), null, "below the threshold: nothing");
});

test("the-main-agents-load-is-counted: the threshold is agents.json data, set through set_agent_setting", () => {
  assert.equal(parseAgentSettings({ version: 1, roles: {}, agent_messages_per_hour: 20 }).file.agent_messages_per_hour, 20);
  assert.equal(parseAgentSettings({ version: 1, roles: {}, agent_messages_per_hour: 0 }).file.agent_messages_per_hour, undefined);
  assert.equal(LOAD.agentMessagesPerHour, 12);
  assert.ok(setAgentSettingRpc.input.safeParse({ agent_messages_per_hour: 20 }).success);
  assert.ok(setAgentSettingRpc.input.safeParse({ agent_messages_per_hour: null }).success, "null: back to the default");
  assert.ok(setAgentSettingRpc.input.safeParse({ role: "about", entry: null }).success, "the roles' writes are as before");
  assert.ok(!setAgentSettingRpc.input.safeParse({}).success);
});

test("the-main-agents-load-is-counted: the advice is a tip (the switch), the counts are facts (the replies keep them)", () => {
  const f = featureById("coordination")!;
  assert.ok(f.gates.some((g: { id: string }) => g.id === "coordination:load"), "the advice is gated by Coordination tips");
  assert.match(loadLine(14, 20), /^14 of your 20 turns this hour started from agent reports: give each area a coordinator so its reports stop there\. The developer's own instructions win\.$/);
  const parsed = syncWorkspaceRpc.output.parse({ workspaceId: "w", synced: true, coordination: loadLine(14, 20) });
  assert.equal(parsed.coordination, loadLine(14, 20), "the reply schema keeps the line");
  const shape = (agentStatusRpc.output as unknown as { shape: Record<string, unknown> }).shape;
  assert.ok("load" in shape, "workspace_status keeps load");
  const handed = (id: string, patch: Partial<Obligation> = {}): Obligation => ({ id, title: "Port the export", status: "waiting", afterPrs: [], evidence: "", enable_follow_up: false, revision: 0, workingAgentId: "helper", ...patch });
  assert.equal(handoffsWaiting(workspace({ obligations: [handed("a"), handed("b", { status: "done" }), handed("c", { workingAgentId: "main-agent" })] })), 1);
});

test("the-main-agents-load-is-counted: the phrase's parts wrap as units, and a separator never ends a line", () => {
  const line = keepParts(["14 messages in the last hour · 13 from agents"]);
  // The only break opportunities are the plain spaces before each "·".
  assert.deepEqual(line.split(" "), ["14\u00a0messages\u00a0in\u00a0the\u00a0last\u00a0hour", "·\u00a013\u00a0from\u00a0agents"]);
  assert.equal(keepParts(["Main agent", "idle", "14 messages in the last hour · 13 from agents"]).split(" ").length, 4, "four parts, one break before each of the three separators");
  const long = "Seller payouts and refunds documentation coordinator";
  assert.ok(keepParts([long, "idle"]).startsWith(long), "a part longer than a line keeps its spaces, so it still wraps");
  assert.equal(keepParts([]), "");
});
