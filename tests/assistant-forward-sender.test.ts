import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { messageSender, developerWords } from "../shared/message-sender";
import { tailSteps } from "../shared/home";
import { timelineRefs } from "../shared/linked-extract";
import { classify, latestPrompt, turnPrompt, type Ledger, type Sources } from "../server/inbox-classifier";
import { PaseoGateway, type Agent, type Daemon, type withDaemon } from "../server/daemon";
import { Overseer, type OverseerPaseo } from "../server/overseer";
import type { State } from "../shared/model";
import { testQueue } from "./support/queue";
import { rm, tempDir } from "./support/store-temp-dir";

/**
 * Invariant `assistant-forwards-come-from-the-assistant` (Tom 2026-12-17: "when agents receive messages from the
 * assistant, make it look nice, at least like it looks when subagents send messages to the daddy agent"). The
 * Assistant's forward goes out with the Assistant's own agent as its Paseo sender, so the agent's chat shows Paseo's
 * "Sent by Assistant" bubble instead of a bubble that reads as the developer's typing. The words still open with
 * "From the developer via the Assistant:" (whose words they are), every Follow-up reader still classifies the delivery
 * as an overseer-forward in both shapes Paseo gives it (the marked transcript text and the projected agent_message
 * tool call), and a reply to an open ask still clears it through the ledger.
 */

const NOW = Date.parse("2026-11-20T08:30:00.000Z");
const FORWARD = "From the developer via the Assistant: try the smaller batch size first";
const ASSISTANT = "assistant-heron";
/** The line under Paseo's "Sent by Assistant" header: the header already names the Assistant. */
const SHORT = "From the developer:";
/** Paseo 0.18.1+'s marked form of an agent sender's message (agent-messages/envelope.js formatAgentMessage). */
const mark = (text: string, attrs: Record<string, string>) => `${text}\n\n<paseo-message${Object.entries({ ...attrs, length: String(text.length) }).map(([k, v]) => ` ${k}="${v}"`).join("")}/>`;
const MARKED = mark(FORWARD, { kind: "agent-message", "message-id": "msg-wren", "source-agent-id": ASSISTANT, "source-agent-title": "Assistant" });
/** Paseo's live projection of the same delivery (projectAgentMessage): a completed agent_message tool call. */
const projected = (id = "msg-wren", text = FORWARD) => ({
  type: "tool_call", callId: `paseo-agent-message:${id}`, name: "agent_message", status: "completed", error: null,
  agentMessage: { event: "message", sender: { id: ASSISTANT, title: "Assistant" }, text },
  detail: { type: "plain_text", text, icon: "bot" },
});
const sources = (ledger: Ledger): Sources => ({ ledger: async () => ledger, defer: async () => false, session: async () => false, schedule: async () => false });

test("a forward with the Assistant as its sender is still the developer's words via the Assistant", () => {
  assert.deepEqual(messageSender(MARKED), { kind: "overseer-forward", text: "try the smaller batch size first" });
  assert.equal(developerWords(MARKED), "try the smaller batch size first");
  // Another agent's marked message that doesn't open with the forward line stays that agent's.
  assert.equal(messageSender(mark("ship it", { kind: "agent-message", "message-id": "m2", "source-agent-id": "a9", "source-agent-title": "Release captain" })).kind, "agent");
});

test("the projected forward reads as You, via the Assistant on Home and in the Chat section, never as another agent", () => {
  assert.deepEqual(tailSteps([projected() as never]), [{ kind: "message", from: "You, via the Assistant", text: "try the smaller batch size first" }]);
  assert.equal(timelineRefs([{ seqStart: 1, item: projected("m3", `${FORWARD} https://linear.app/acme/issue/ACME-7`) }]).length, 0, "a forward is Follow-up's own text, never evidence");
});

test("a reply to an open ask, delivered from the Assistant, still clears it through the ledger", async () => {
  const latest = latestPrompt([projected()]);
  assert.ok(latest && latest.message, "the forward is the newest prompt, not an anonymous agent note");
  assert.equal(latest.sender.kind, "overseer-forward");
  const started = turnPrompt([projected()]);
  assert.equal(started.from, null, "the turn wasn't started by another agent");
  assert.equal(started.message?.messageId, "msg-wren");
  const ledger: Ledger = [{ agentId: "a1", messageId: "msg-wren", at: new Date(NOW).toISOString(), by: "developer" }];
  assert.equal(await classify(started.message, "a1", NOW, sources(ledger)), "tom", "reply_to_ask clears the flag");
  assert.equal(await classify(started.message, "a1", NOW, sources([{ ...ledger[0], by: undefined }])), "follow-up", "a new task doesn't");
  assert.equal(await classify(started.message, "a1", NOW, sources([])), "follow-up", "with no ledger entry it is automation, never the developer");
});

test("send_to_agent queues the forward with the Assistant as its sender", async t => {
  const dir = await tempDir(t, "forward-sender-");
  const queued: { agentId: string; text: string; from?: string }[] = [];
  const state: State = { version: 1, workspaces: [] };
  const agents: Record<string, { workspaceId: string }> = { a1: { workspaceId: "w1" } };
  let n = 0;
  const paseo: OverseerPaseo = {
    workspaces: {
      async create() { const id = `w-new-${++n}`; return { id, agents: { async create() { const aid = `${ASSISTANT}-${n}`; agents[aid] = { workspaceId: id }; return { id: aid }; } } }; },
      ref: () => ({ refresh: async () => ({ archivedAt: null }) }),
    },
    agents: { ref: (id: string) => ({
      refresh: async () => agents[id] ? { agent: { id, workspaceId: agents[id].workspaceId, status: "idle", archivedAt: null, title: "Main", activeTurn: null } } : null,
      send: async () => undefined,
      timeline: { refetch: async () => ({ entries: [] }) },
    }) },
    projects: { list: async () => ({ entries: [{ projectId: "p", projectName: "acme-app" }] }) },
  };
  const overseer = new Overseer({
    directory: dir, store: { snapshot: async () => state }, sources: sources([]), priorities: { read: async () => [] }, enabled: async () => true, provider: "demo/claude-opus-5-5", now: () => NOW,
    inbox: { async list() { return { rows: [] }; }, async brief() { return null; }, async noteDelivery() {} },
    workspaces: async () => [{ id: "w1", name: "Exports", project: "acme-app", projectId: "p", activityAt: new Date(NOW).toISOString(), branch: "dana/exports" }],
    enqueue: (agentId, text, _messageId, _by, from) => { queued.push({ agentId, text, from }); },
  } as ConstructorParameters<typeof Overseer>[0]);
  await overseer.start(paseo);
  const ov = (await overseer.state()).agentId!;
  await overseer.act(paseo, ov, "send_to_agent", { agentId: "a1", text: "try the smaller batch size first" });
  assert.deepEqual(queued, [{ agentId: "a1", text: FORWARD, from: ov }]);
});

test("the queue sends a part's sender with it, and never folds a forward into another sender's envelope", async t => {
  const root = await mkdtemp(join(tmpdir(), "follow-forward-queue-"));
  const q = await testQueue(root);
  const seen: { text: string; from?: string }[] = [];
  const deliver = q.courier.deliverTo;
  q.courier.deliverTo = async (target, text, messageId, by, images, from) => { seen.push({ text, from }); return deliver(target, text, messageId, by, images, from); };
  t.after(async () => { q.queue.stop(); await q.queue.writer.flush().catch(() => undefined); await rm(root, { recursive: true, force: true }); });
  q.queue.register("message", { resolve: async () => ({ target: { workspaceId: "w1", recipients: ["a1"] } }), project: async () => undefined } as never);
  q.queue.enqueue({ id: "message:a1:m1", kind: "message", key: "w1", ref: { agentId: "a1" }, messageId: "m1", text: FORWARD, from: ASSISTANT, priority: "now", state: "queued" });
  q.queue.enqueue({ id: "message:a1:m2", kind: "message", key: "w1", ref: { agentId: "a1" }, messageId: "m2", text: "Follow-up turn-end check: sync the sidebar", priority: "now", state: "queued" });
  await q.queue.idle();
  assert.deepEqual(seen.map(s => s.from ?? null).sort(), [ASSISTANT, null].sort(), "two envelopes: the forward from the Assistant, Follow-up's own from nobody");
  assert.equal(seen.find(s => s.from === ASSISTANT)?.text, FORWARD);
});

/** A daemon client for the gateway: `provenance` is the host's agentMessageProvenance (Paseo 0.21.5+ has it). */
function gatewayFixture(o: { provenance: boolean; assistant?: Partial<Agent> | null }) {
  const main = { id: "a1", workspaceId: "w1", labels: {}, status: "idle", pendingPermissions: [], activeTurn: null } as unknown as Agent;
  const assistant = o.assistant === null ? undefined : { id: ASSISTANT, workspaceId: "w-ov", labels: {}, status: "idle", pendingPermissions: [], activeTurn: null, archivedAt: null, ...o.assistant } as unknown as Agent;
  // An unloaded snapshot carries no activeTurn (shared/agent-load.ts isLoaded).
  if (assistant && (o.assistant as { unloaded?: boolean } | undefined)?.unloaded) delete (assistant as { activeTurn?: unknown }).activeTurn;
  const sends: { id: string; text: string; options: Record<string, unknown> }[] = [];
  const client = {
    fetchAgent: async (id: string) => ({ agent: id === main.id ? main : id === ASSISTANT ? assistant : undefined }),
    getLastServerInfoMessage: () => ({ features: o.provenance ? { agentMessageProvenance: true } : {} }),
    sendMessage: async (id: string, text: string, options: Record<string, unknown>) => {
      // The real client refuses a sender before anything leaves when the host can't take one.
      if (options.sourceAgentId && !o.provenance) throw new Error("Update the Paseo host to send messages with agent provenance.");
      sends.push({ id, text, options });
    },
    fetchAgentTimeline: async () => ({ entries: [{ item: projected("msg-otter"), timestamp: new Date(NOW).toISOString() }], hasOlder: false, error: null, gap: false, staleCursor: false }),
  } as unknown as Daemon;
  return { sends, gateway: new PaseoGateway((async work => work(client)) as typeof withDaemon, undefined, async () => false) };
}

test("Paseo gets the Assistant as the sender, under it the shorter line, and the arrival check finds the projected forward", async () => {
  const { sends, gateway } = gatewayFixture({ provenance: true });
  await gateway.deliverTo({ workspaceId: "w1", recipients: ["a1"] }, FORWARD, "msg-otter", undefined, undefined, ASSISTANT);
  assert.equal(sends[0]?.options.sourceAgentId, ASSISTANT);
  assert.equal(sends[0]?.text, `${SHORT} try the smaller batch size first`, "the header names the Assistant, so the line doesn't repeat it");
  await gateway.deliverTo({ workspaceId: "w1", recipients: ["a1"] }, "Follow-up turn-end check: sync", "msg-lark");
  assert.equal(sends[1]?.options.sourceAgentId, undefined, "Follow-up's own messages keep no sender");
  assert.equal(await gateway.arrivedMessage("a1", "msg-otter", new Date(NOW - 1000).toISOString(), "From the developer"), true);
});

test("fallback: a host without agent senders, or a sender that can't be named, gets today's plain message, never an error", async () => {
  // Paseo older than 0.21.5: no agentMessageProvenance.
  const old = gatewayFixture({ provenance: false });
  const sent = await old.gateway.deliverTo({ workspaceId: "w1", recipients: ["a1"] }, FORWARD, "msg-heron", undefined, undefined, ASSISTANT);
  assert.equal(sent.to, "a1");
  assert.deepEqual(old.sends.map(s => [s.text, s.options.sourceAgentId]), [[FORWARD, undefined]], "the long line, no sender");
  // The Assistant's agent isn't loaded (Paseo would have no title for the header) or is archived: plain too.
  for (const assistant of [null, { unloaded: true }, { archivedAt: "2026-11-20T08:00:00.000Z" }]) {
    const f = gatewayFixture({ provenance: true, assistant: assistant as Partial<Agent> | null });
    await f.gateway.deliverTo({ workspaceId: "w1", recipients: ["a1"] }, FORWARD, "msg-wren", undefined, undefined, ASSISTANT);
    assert.deepEqual(f.sends.map(s => [s.text, s.options.sourceAgentId]), [[FORWARD, undefined]], JSON.stringify(assistant));
  }
});

test("fallback: a forward to an agent on another host goes through that host's queue as today's plain message", async t => {
  const dir = await tempDir(t, "forward-away-");
  const queuedHere: unknown[] = [];
  const away: { agentId: string; text: string; by?: string }[] = [];
  const state: State = { version: 1, workspaces: [] };
  let n = 0;
  const agents: Record<string, { workspaceId: string }> = {};
  const paseo: OverseerPaseo = {
    workspaces: {
      async create() { const id = `w-new-${++n}`; return { id, agents: { async create() { const aid = `${ASSISTANT}-${n}`; agents[aid] = { workspaceId: id }; return { id: aid }; } } }; },
      ref: () => ({ refresh: async () => ({ archivedAt: null }) }),
    },
    agents: { ref: (id: string) => ({
      refresh: async () => agents[id] ? { agent: { id, workspaceId: agents[id].workspaceId, status: "idle", archivedAt: null, title: "Assistant", activeTurn: null } } : null,
      send: async () => undefined,
      timeline: { refetch: async () => ({ entries: [] }) },
    }) },
    projects: { list: async () => ({ entries: [{ projectId: "p", projectName: "acme-app" }] }) },
  };
  const overseer = new Overseer({
    directory: dir, store: { snapshot: async () => state }, sources: sources([]), priorities: { read: async () => [] }, enabled: async () => true, provider: "demo/claude-opus-5-5", now: () => NOW,
    inbox: { async list() { return { rows: [] }; }, async brief() { return null; }, async noteDelivery() {} },
    workspaces: async () => [],
    enqueue: (...args) => { queuedHere.push(args); },
    fleet: {
      elsewhere: () => null, merged: rows => rows as never,
      hostOfAgent: id => id === "far-1" ? { hostId: "h2", label: "build-box", at: NOW } : null,
      queue: async (_host, agentId, text, by) => { away.push({ agentId, text, by }); return { id: "o1" }; },
    },
  } as ConstructorParameters<typeof Overseer>[0]);
  await overseer.start(paseo);
  const ov = (await overseer.state()).agentId!;
  const r = await overseer.act(paseo, ov, "send_to_agent", { agentId: "far-1", text: "try the smaller batch size first" }) as { queued: boolean };
  assert.equal(r.queued, true);
  assert.deepEqual(away, [{ agentId: "far-1", text: FORWARD, by: undefined }], "the long line, no sender");
  assert.deepEqual(queuedHere, []);
});

test("the shorter line is the Assistant's forward only under an agent sender; typed by the developer it is theirs", async () => {
  const SHORT_FORWARD = `${SHORT} try the smaller batch size first`;
  const marked = mark(SHORT_FORWARD, { kind: "agent-message", "message-id": "msg-lark", "source-agent-id": ASSISTANT, "source-agent-title": "Assistant" });
  assert.deepEqual(messageSender(marked), { kind: "overseer-forward", text: "try the smaller batch size first" });
  assert.deepEqual(tailSteps([projected("msg-lark", SHORT_FORWARD) as never]), [{ kind: "message", from: "You, via the Assistant", text: "try the smaller batch size first" }]);
  const started = turnPrompt([projected("msg-lark", SHORT_FORWARD)]);
  assert.equal(started.from, null);
  const ledger: Ledger = [{ agentId: "a1", messageId: "msg-lark", at: new Date(NOW).toISOString(), by: "developer" }];
  assert.equal(await classify(started.message, "a1", NOW, sources(ledger)), "tom", "a reply to the open ask clears it");
  assert.equal(await classify(started.message, "a1", NOW, sources([])), "follow-up", "no ledger entry: automation");
  // The developer typing the same words in the chat: a plain user message, or Paseo's user-message marker.
  for (const typed of [SHORT_FORWARD, mark(SHORT_FORWARD, { kind: "user-message", "message-id": "u9" })]) {
    assert.deepEqual(messageSender(typed), { kind: "developer", text: SHORT_FORWARD });
    assert.equal(await classify({ text: typed }, "a1", NOW, sources([])), "tom", "their own message still answers");
  }
});

test("messages already sent with the long line keep working in every shape", async () => {
  const ledger: Ledger = [{ agentId: "a1", messageId: "msg-old", at: new Date(NOW).toISOString(), by: "developer" }];
  // Before 1016: a plain user message. 1016's first beta: the long line under an agent sender, marked or projected.
  for (const text of [FORWARD, MARKED]) {
    assert.deepEqual(messageSender(text), { kind: "overseer-forward", text: "try the smaller batch size first" });
    assert.equal(await classify({ text, messageId: "msg-old" }, "a1", NOW, sources(ledger)), "tom");
  }
  const started = turnPrompt([projected("msg-old")]);
  assert.equal(await classify(started.message, "a1", NOW, sources(ledger)), "tom");
});

test("the arrival check looks for the words, which both lines carry", async () => {
  const root = await mkdtemp(join(tmpdir(), "follow-forward-marker-"));
  const markers: string[] = [];
  const q = await testQueue(root, { deliver: async () => { throw new Error("socket closed"); }, arrived: async (_a, _id, _since, marker) => { markers.push(marker); return false; } });
  t_after.push(async () => { q.queue.stop(); await q.queue.writer.flush().catch(() => undefined); await rm(root, { recursive: true, force: true }); });
  q.queue.register("message", { resolve: async () => ({ target: { workspaceId: "w1", recipients: ["a1"] } }), project: async () => undefined } as never);
  q.queue.enqueue({ id: "message:a1:m9", kind: "message", key: "w1", ref: { agentId: "a1" }, messageId: "m9", text: FORWARD, from: ASSISTANT, priority: "now", state: "queued" });
  await q.queue.idle();
  for (let i = 0; i < 3 && !markers.length; i++) { await q.timers.fire(); await q.queue.idle(); }
  assert.ok(markers.length, "the uncertain send was checked");
  assert.equal(markers[0], "try the smaller batch size first");
});
const t_after: (() => Promise<void>)[] = [];
test.after(async () => { for (const f of t_after) await f(); });
