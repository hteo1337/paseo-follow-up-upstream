// Invariant 494 (a-quota-stop-waits): a turn a provider's usage limit stopped waits under Home's Waiting on others,
// never a Needs-you or Catch-up card; anything that isn't an explicit usage-limit stop stays an ordinary error.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { quotaHintOf, quotaResetsAt, quotaStop } from "../shared/quota-stop";
import { newEntry, reduce, type InboxRow } from "../shared/inbox";
import { buildHome, quotaLine } from "../shared/home";
import { listEntries, quotaHintOnce } from "../shared/list-entries";
import { deckCards, needsSource } from "../shared/catch-up";
import { needsYou } from "../shared/attention";
import { FAILED_TURN_HOLD, quotaHold, summary, type Workspace } from "../shared/model";
import { holdOnTurnEnd } from "../shared/status";
import { Inbox, type AgentInfo, type Directory } from "../server/inbox";
import type { Usage, UsageAccount } from "../shared/usage";
import type { QuotaHint } from "../shared/quota-stop";
import { workspace } from "./fixtures";
import { testStore, rm } from "./support/store-temp-dir";
import { quiesce } from "./support/queue";

const NOW = Date.parse("2026-11-09T09:50:00.000Z");
const iso = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();

// Invented texts, in each provider's own shape.
const CLAUDE_STOPS = [
  "Claude AI usage limit reached|1799999999",
  "Claude usage limit reached. Your limit will reset at 4pm (Etc/UTC).",
  "5-hour limit reached ∙ resets 4pm",
  "Weekly limit reached · resets Thu 9am",
  "You've hit your limit · resets 4pm (Etc/UTC)",
  "You’ve hit your weekly limit · resets Fri 8am",
];
const CODEX_STOPS = [
  "You've hit your usage limit. Upgrade to a larger plan or try again in 2 hours 14 minutes.",
  "stream error: usage_limit_reached",
];
const ORDINARY = [
  "API error 429 · rate_limit_error · Number of requests has exceeded your rate limit",
  "Rate limit reached for example-model in organization org-demo on tokens per min.",
  "Your credit balance is too low to access the API. Please go to Plans & Billing.",
  "You exceeded your current quota, please check your plan and billing details. (insufficient_quota)",
  "You're out of extra usage · resets 4pm",
  "Invalid API key · Please run /login",
  "API error 529 · overloaded_error",
  "",
];

test("494: each provider's explicit usage-limit stop is recognised; generic limits, credit and sign-in asks are not", () => {
  for (const m of CLAUDE_STOPS) assert.equal(quotaStop(m), "claude", m);
  for (const m of CODEX_STOPS) assert.equal(quotaStop(m), "codex", m);
  for (const m of ORDINARY) assert.equal(quotaStop(m), null, m);
  assert.equal(quotaStop(null), null);
});

const account = (id: string, family: "claude" | "codex", windows: [number, string | null][]): UsageAccount =>
  ({ id, name: id, family, isDefault: false, readAt: iso(0), windows: windows.map(([pct, resetsAt], i) => ({ id: `w${i}`, label: `w${i}`, pct, resetsAt })) });

test("494: the reset comes only from one account of that provider at 100%, its latest full window", () => {
  assert.equal(quotaResetsAt([account("a", "claude", [[100, iso(30)], [100, iso(600)], [40, iso(900)]])], "claude", NOW), iso(600));
  assert.equal(quotaResetsAt([account("a", "claude", [[99, iso(30)]])], "claude", NOW), null, "not at its limit");
  assert.equal(quotaResetsAt([account("a", "claude", [[100, iso(-5)]])], "claude", NOW), null, "a reset already passed");
  assert.equal(quotaResetsAt([account("a", "claude", [[100, iso(30)]]), account("b", "claude", [[100, iso(90)]])], "claude", NOW), null, "two accounts at the limit: which one is a guess");
  assert.equal(quotaResetsAt([account("a", "codex", [[100, iso(30)]])], "claude", NOW), null, "another provider's window");
  assert.equal(quotaResetsAt([account("a", "codex", [[100, iso(30)]]), account("b", "claude", [[20, iso(30)]])], "codex", NOW), iso(30));
});

test("494: the hint line follows whether Session Guard protects the agent", () => {
  assert.equal(quotaHintOf({ status: "absent", reason: "not-installed" }), "readme");
  assert.equal(quotaHintOf({ status: "absent", reason: "no-method" }), "settings");
  assert.equal(quotaHintOf({ status: "unknown" }), "none", "couldn't ask: say nothing");
  assert.equal(quotaHintOf({ status: "ok", value: { governor: "active", protected: true } }), "none");
  assert.equal(quotaHintOf({ status: "ok", value: { governor: "active", protected: false } }), "settings");
  assert.equal(quotaHintOf({ status: "ok", value: { governor: "off", protected: false } }), "settings");
  assert.equal(quotaHintOf({ status: "ok", value: { governor: "deferred", protected: false } }), "none", "the standalone Session Guard governs");
  assert.equal(quotaHintOf({ status: "ok", value: "garbage" }), "none");
});

test("494: a quota turn end flags nothing and records the wait; a message or the next turn end clears it", () => {
  const quota = { type: "turn_end", outcome: "canceled", guard: "waiting", detail: "5-hour limit reached", quota: { provider: "claude", resetsAt: iso(60) } } as const;
  const e = reduce(newEntry("a1"), quota, iso(0));
  assert.equal(e.needs, null);
  assert.deepEqual(e.quota, { at: iso(0), provider: "claude", resetsAt: iso(60) });
  assert.equal(reduce(e, { type: "message", from: "tom" }, iso(1)).quota, null);
  assert.equal(reduce(e, { type: "message", from: "automation" }, iso(1)).quota, null);
  assert.equal(reduce(e, { type: "turn_end", outcome: "completed", detail: "done" }, iso(2)).quota, null);
  assert.equal(reduce(e, { type: "permission", requestId: "p1", detail: "Run the demo migration?" }, iso(2)).quota?.provider, "claude", "a permission ask keeps the wait and flags on its own");
});

// The worker's inbox, as tests/brief.test.ts builds it.
const agentInfo = (patch: Partial<AgentInfo> & { id: string }): AgentInfo => ({ workspaceId: "w1", parentAgentId: null, title: "Main", status: "idle", archivedAt: null, updatedAt: iso(0), lastUserMessageAt: null, requiresAttention: false, attentionReason: null, ...patch });
async function service(o: { usage?: Usage; hint?: QuotaHint; agents?: AgentInfo[] } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "quota-"));
  const agents = o.agents ?? [agentInfo({ id: "main" })];
  const directory: Directory = {
    async agents() { return agents; }, async workspaces() { return [{ id: "w1", name: "Demo workspace" }]; },
    async agent(id) { return agents.find(a => a.id === id) ?? null; }, async tail() { return []; }, async clearAttention() {},
  };
  const inbox: Inbox = testStore(Inbox, dir, {
    enabled: async () => ({ enable_inbox: true, enable_inbox_pr_closed: true }), directory,
    sources: { ledger: async () => (await inbox.store.snapshot()).ledger, defer: async () => false, session: async () => false, schedule: async () => false },
    guard: async () => null, graceMs: 5, settleMs: 40, settleStepMs: 5, now: () => NOW,
    usage: async () => o.usage ?? { available: false, source: null, accounts: [] },
    quotaHint: async () => o.hint ?? "none",
  });
  await inbox.store.mutate(s => { s.importedAt = iso(-60); s.lastSeen = iso(-1); s.primedAt = iso(-60); s.notifiedAt = iso(-60); });
  return { inbox, entry: async () => (await inbox.store.snapshot()).entries.main, done: async () => { await quiesce(inbox); await rm(dir, { recursive: true, force: true }); } };
}
const main = { id: "main", workspaceId: "w1", parentAgentId: null };

test("494: a failed turn with a usage-limit stop waits with its reset; the row carries it and the hint", async () => {
  const s = await service({ usage: { available: true, source: "rpc", accounts: [account("acme", "claude", [[100, iso(75)]])] }, hint: "readme" });
  await s.inbox.turnEnded(main, { kind: "failed", error: { message: "5-hour limit reached ∙ resets 11am" } }, "t1");
  const e = await s.entry();
  assert.equal(e.needs, null, "no Needs-you flag");
  assert.equal(e.brief, null, "no error card for Catch up");
  assert.equal(e.quota?.resetsAt, iso(75));
  const [row] = (await s.inbox.list()).rows;
  assert.deepEqual(row.quota, { provider: "claude", resetsAt: iso(75), hint: "readme" });
  await s.done();
});

test("494: reset time unknown without a matching full window; an ordinary failure still flags an error", async () => {
  const s = await service();
  await s.inbox.turnEnded(main, { kind: "failed", error: { message: "You've hit your usage limit. Try again in 3 days." } }, "t1");
  const [row] = (await s.inbox.list()).rows;
  assert.deepEqual(row.quota, { provider: "codex", resetsAt: null, hint: "none" });
  await s.inbox.turnEnded(main, { kind: "failed", error: { message: "API error 429 · rate_limit_error" } }, "t2");
  const e = await s.entry();
  assert.deepEqual(e.needs?.reasons.map(r => r.reason), ["error"]);
  assert.equal(e.quota, null, "the newest turn end decides");
  await s.done();
});

const NOW_ROW = (agentId: string, patch: Partial<InboxRow> = {}): InboxRow => ({
  agentId, workspaceId: `w-${agentId}`, title: "Main", workspaceTitle: `Workspace ${agentId}`, multiRoot: false, status: "idle", delegatedFrom: null, resumesAt: null,
  lastActivityAt: iso(-5), needs: null, snooze: null, signedOffAt: null, undoable: false, seq: 1, muteTurn: false, enable_finish_flags: true, brief: null, ...patch,
});
const groupOf = (model: ReturnType<typeof buildHome>, key: string) => model.groups.find(g => g.items.some(i => i.key === key))?.id ?? null;

test("494: Home lists a quota stop under Waiting on others; Needs you and Catch up skip it; a permission still shows", () => {
  const quota = { provider: "claude" as const, resetsAt: iso(110), hint: "settings" as const };
  const asks = { reasons: [{ reason: "permission" as const, at: iso(-2), detail: "Run the demo migration?", dedupeKey: "permission:p1" }], since: iso(-2) };
  const rows = [NOW_ROW("q1", { quota }), NOW_ROW("q2", { quota: { ...quota, resetsAt: null, hint: "none" } }), NOW_ROW("q3", { quota, needs: asks })];
  const model = buildHome({ now: NOW, rows, tracked: [], paseo: [] });
  assert.equal(groupOf(model, "agent:q1"), "waiting");
  assert.equal(groupOf(model, "agent:q2"), "waiting");
  assert.equal(groupOf(model, "agent:q3"), "needs", "a permission ask in the same workspace still shows");
  const q1 = model.byKey.get("agent:q1")!, q2 = model.byKey.get("agent:q2")!;
  assert.match(q1.line, /^Waiting for provider quota · resets \d\d:\d\d$/);
  assert.equal(q1.quotaHint, "settings");
  assert.equal(q2.line, "Waiting for provider quota · reset time unknown");
  assert.equal(q2.quotaHint, undefined, "Session Guard on (or unknown): no hint line");
  assert.deepEqual(model.groups.find(g => g.id === "needs")?.items.map(i => i.key), ["agent:q3"], "only the permission counts in Needs you");
  const deck = deckCards({ model, ...needsSource(rows, () => undefined, NOW) });
  assert.deepEqual(deck.map(c => c.s.key), ["agent:q3"], "Catch up deals no quota card");
});

test("494: the Smart Session line shows once per group, on its first quota row", () => {
  const quota = { provider: "claude" as const, resetsAt: iso(110), hint: "readme" as const };
  const rows = [NOW_ROW("q1", { quota, lastActivityAt: iso(-9) }), NOW_ROW("q2", { quota: { ...quota, resetsAt: null }, lastActivityAt: iso(-7) }), NOW_ROW("q3", { quota, lastActivityAt: iso(-3) })];
  const model = buildHome({ now: NOW, rows, tracked: [], paseo: [] });
  const drawn = listEntries({ model, closed: new Set(), openProjects: new Set(), pages: {}, results: null, hits: null, filter: null, overseer: false, touch: false, afterNeeds: false })
    .flatMap(e => e.type === "row" && e.s.group === "waiting" ? [e.s] : []);
  assert.equal(drawn.length, 3);
  assert.deepEqual(drawn.map(s => s.quotaHint ?? null), ["readme", null, null], "one line for the group, on its first row");
  assert.equal(new Set(drawn.map(s => s.sig)).size, 3);
  assert.notEqual(drawn[1].sig, model.byKey.get(drawn[1].key)!.sig, "a row that drops the line redraws");
  // A different place (installed, not protecting this agent) is its own line.
  const mixed = buildHome({ now: NOW, rows: [...rows, NOW_ROW("q4", { quota: { ...quota, hint: "settings" } })], tracked: [], paseo: [] });
  const kinds = quotaHintOnce(mixed.groups.flatMap(g => g.items.map(s => ({ type: "row" as const, key: s.key, s })))).flatMap(e => e.type === "row" && e.s.quotaHint ? [e.s.quotaHint] : []);
  assert.deepEqual(kinds.sort(), ["readme", "settings"]);
});

test("494: the quota line says when the limit resets, or that it has", () => {
  assert.equal(quotaLine(null, NOW), "Waiting for provider quota · reset time unknown");
  assert.match(quotaLine(iso(30), NOW), /resets \d\d:\d\d$/);
  assert.match(quotaLine(iso(3 * 24 * 60), NOW), /resets \S+ \d\d:\d\d$/, "another day names it");
  assert.match(quotaLine(iso(-10), NOW), /^Provider quota reset at \d\d:\d\d · send a message to continue$/);
  const fr = (key: string) => `fr:${key}`;
  assert.equal(quotaLine(null, NOW, fr as never), "fr:home.quota.unknown", "through the text layer");
});

test("494: Follow-up's automatic hold from a quota stop waits, never a Needs-you item", () => {
  const w = workspace({ id: "w1", mainAgentId: "main" }) as Workspace;
  const held = holdOnTurnEnd(w, { agentId: "main", turnId: "t1", at: iso(0), outcome: { kind: "failed", error: { message: "Claude usage limit reached. Your limit will reset at 4pm." } }, prompt: null, newerTurn: false });
  assert.equal(held, true, "auto-sends still wait");
  assert.equal(w.hold, FAILED_TURN_HOLD);
  assert.equal(quotaHold(w), true);
  assert.deepEqual(needsYou(w, NOW).filter(i => i.kind === "hold"), []);
  assert.equal(summary(w, NOW).status, "waiting");
  const other = workspace({ id: "w2", mainAgentId: "main" }) as Workspace;
  holdOnTurnEnd(other, { agentId: "main", turnId: "t1", at: iso(0), outcome: { kind: "failed", error: { message: "API error 529 · overloaded_error" } }, prompt: null, newerTurn: false });
  assert.equal(quotaHold(other), false);
  assert.equal(needsYou(other, NOW).filter(i => i.kind === "hold").length, 1, "an ordinary failure still asks");
  assert.equal(summary(other, NOW).status, "needs-you");
});
