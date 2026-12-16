import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { usageStats, PERIODS, type TipContext, type UsageRecord, type UsageStats } from "../shared/usage-stats";
import { mergeUsageStats, seenParts, USAGE_SEEN_MS, type HostUsage, type UsageSeen } from "../shared/usage-fleet";
import { PARITY } from "../server/agent-parity";

// the-usage-page-sums-every-host (AGENTS.md invariant 508). Invented data only: dev-box and laptop, made-up workspaces.
const NOW = Date.parse("2031-04-15T12:00:00Z");
const RESET = "2031-04-15T14:00:00Z";
const at = (minAgo: number) => new Date(NOW - minAgo * 60_000).toISOString();
const row = (o: Partial<UsageRecord> & Pick<UsageRecord, "name">): UsageRecord => ({
  v: 1, at: at(30), kind: "job", trigger: "background", provider: "claude", model: "claude-haiku-9", workspaceId: null, ok: true, reason: null,
  inputTokens: 1000, cachedInputTokens: 0, outputTokens: 100, costUsd: 0.01, durationMs: 900, ...o,
});
const ctx = (workspaces: TipContext["workspaces"]): TipContext => ({
  overseerModel: null, rankerCadence: 60, summariesCap: 60, saved: {}, compassCadence: "2h",
  on: { overseer: true, ranker: true, summaries: true, compass: true, dispatch: true }, enable_auto_sends_default: true, workspaces,
});
const DEV_WS = { "ws-dev-1": { title: "acme/app checkout", enable_auto_sends: true } };
const LAPTOP_WS = { "ws-lap-1": { title: "acme/app docs", enable_auto_sends: true }, "ws-lap-2": { title: "acme/api", enable_auto_sends: true } };
const stats = (records: UsageRecord[], period: UsageStats["period"], workspaces: TipContext["workspaces"], machine: number | null = null) =>
  usageStats(records, { period, now: NOW, ctx: ctx(workspaces), window: { account: "Claude", pct: 40, resetsAt: RESET }, machineWindowCostUsd: machine, autoTurnsPerHour: 6 });

const devRecords: UsageRecord[] = [
  row({ name: "about", at: at(20) }), row({ name: "about", at: at(200) }), row({ name: "rank", at: at(60), inputTokens: 40_000 }),
  row({ name: "auto-send", kind: "agent-turn", workspaceId: "ws-dev-1", at: at(10), inputTokens: 300_000, costUsd: 1.2 }),
  row({ name: "about", ok: false, reason: "ceiling", inputTokens: null, outputTokens: null, at: at(15) }),
  row({ name: "overseer", kind: "agent-turn", trigger: "developer", at: at(3 * 24 * 60), inputTokens: 9000 }),
];
const laptopRecords: UsageRecord[] = [
  row({ name: "auto-send", kind: "agent-turn", workspaceId: "ws-lap-1", at: at(40), inputTokens: 500_000, costUsd: 2 }),
  row({ name: "auto-send", kind: "agent-turn", workspaceId: "ws-lap-2", at: at(90), inputTokens: 120_000, costUsd: null }),
  row({ name: "compass-extract", at: at(100), model: "claude-sonnet-9" }),
  row({ name: "auto-send", kind: "agent-turn", workspaceId: "ws-lap-1", ok: false, reason: "paced", inputTokens: null, outputTokens: null, at: at(5) }),
  row({ name: "rank", at: at(5 * 24 * 60), inputTokens: 7000 }),
];
const part = (hostId: string, label: string, here: boolean, s: UsageStats | null, reason: HostUsage["reason"] = null): HostUsage => ({ hostId, label, here, stats: s, reason, seenAt: null });

test("508: the summed page counts what one page over both hosts' records counts, for every period", () => {
  for (const period of PERIODS) {
    const merged = mergeUsageStats([part("h-dev", "dev-box", true, stats(devRecords, period, DEV_WS)), part("h-lap", "laptop", false, stats(laptopRecords, period, LAPTOP_WS))]);
    const union = stats([...devRecords, ...laptopRecords], period, { ...DEV_WS, ...LAPTOP_WS });
    for (const k of ["tokens", "calls", "uncosted", "unknown", "byItself"] as const) assert.equal(merged[k], union[k], `${period} ${k}`);
    assert.deepEqual(merged.held, union.held, `${period} held`);
    assert.equal(merged.costUsd?.toFixed(6), union.costUsd?.toFixed(6), `${period} cost`);
    const lines = (s: UsageStats) => s.features.map(f => [f.feature, f.tokens, f.calls, f.share.toFixed(6), f.heavy]);
    assert.deepEqual(lines(merged), lines(union), `${period} lines`);
    assert.equal(merged.buckets.reduce((a, b) => a + b.tokens, 0), union.buckets.reduce((a, b) => a + b.tokens, 0), `${period} bars`);
    assert.equal(merged.first, union.first, `${period} first`);
    assert.deepEqual(merged.hosts?.map(h => [h.label, h.counted]), [["dev-box", true], ["laptop", true]]);
  }
});

test("508: one host is unchanged; a host that isn't counted is named with why, never summed as zero", () => {
  const own = stats(devRecords, "today", DEV_WS);
  assert.equal(mergeUsageStats([part("h-dev", "dev-box", true, own)]), own);
  const merged = mergeUsageStats([part("h-dev", "dev-box", true, own), part("h-lap", "laptop", false, null, "offline")]);
  assert.equal(merged.tokens, own.tokens);
  assert.deepEqual(merged.hosts?.map(h => [h.label, h.counted, h.reason]), [["dev-box", true, null], ["laptop", false, "offline"]]);
});

test("508: Auto-send's rows name their host and its tip's button covers every host's workspaces", () => {
  const merged = mergeUsageStats([part("h-dev", "dev-box", true, stats(devRecords, "today", DEV_WS)), part("h-lap", "laptop", false, stats(laptopRecords, "today", LAPTOP_WS))]);
  const auto = merged.features.find(f => f.feature === "autosend")!;
  assert.deepEqual(auto.workspaces.map(w => [w.id, w.host]), [["ws-lap-1", "laptop"], ["ws-dev-1", "dev-box"], ["ws-lap-2", "laptop"]]);
  assert.deepEqual(auto.hosts?.map(h => h.label), ["dev-box", "laptop"]);
  assert.equal(auto.tip?.action?.kind, "autosend");
  if (auto.tip?.action?.kind === "autosend") {
    assert.deepEqual([...auto.tip.action.workspaceIds].sort(), ["ws-dev-1", "ws-lap-1", "ws-lap-2"]);
    assert.equal(auto.tip.action.label, "Turn off in all 3 workspaces");
  }
});

test("508: the 5-hour share counts the hosts on the mounted host's meter account", () => {
  const dev = stats(devRecords, "window", DEV_WS, 10), lap = stats(laptopRecords, "window", LAPTOP_WS, 20);
  const merged = mergeUsageStats([part("h-dev", "dev-box", true, dev), part("h-lap", "laptop", false, lap)]);
  const ours = dev.limit!.ourCostUsd + lap.limit!.ourCostUsd, machine = dev.limit!.machineCostUsd + lap.limit!.machineCostUsd;
  assert.equal(merged.limit!.ourPct.toFixed(6), (40 * ours / machine).toFixed(6));
  const other = { ...lap, limit: { ...lap.limit!, account: "Claude (other login)" } };
  assert.equal(mergeUsageStats([part("h-dev", "dev-box", true, dev), part("h-lap", "laptop", false, other)]).limit!.ourPct, dev.limit!.ourPct);
});

test("508: today against an average day sums both hosts' days", () => {
  const dev = { ...stats(devRecords, "today", DEV_WS), averageDay: 1000, tokens: 3000 };
  const lap = { ...stats(laptopRecords, "today", LAPTOP_WS), averageDay: 3000, tokens: 1000 };
  assert.equal(mergeUsageStats([part("h-dev", "dev-box", true, dev), part("h-lap", "laptop", false, lap)]).vsAverage, 1);
  // An older copy can't say its average: no ratio rather than a wrong one.
  const old = { ...lap, averageDay: undefined };
  assert.equal(mergeUsageStats([part("h-dev", "dev-box", true, dev), part("h-lap", "laptop", false, old)]).vsAverage, null);
});

test("508: an agent's read sums what the app handed over while fresh, then names the host as not seen", () => {
  const lap = stats(laptopRecords, "today", LAPTOP_WS);
  const seen: UsageSeen = { period: "today", at: new Date(NOW).toISOString(), hosts: [
    { hostId: "h-dev", label: "dev-box", here: true, reason: null, stats: null },
    { hostId: "h-lap", label: "laptop", here: false, reason: null, stats: lap },
  ] };
  const fresh = seenParts(seen, "today", NOW + 60_000);
  assert.deepEqual(fresh.here, { hostId: "h-dev", label: "dev-box" });
  assert.equal(fresh.others[0]!.stats, lap);
  assert.equal(fresh.others[0]!.seenAt, seen.at);
  const old = seenParts(seen, "today", NOW + USAGE_SEEN_MS + 1);
  assert.equal(old.others[0]!.stats, null);
  assert.equal(old.others[0]!.reason, "unseen");
  assert.deepEqual(seenParts(seen, "week", NOW).others, []);
  const merged = mergeUsageStats([part("h-dev", "dev-box", true, stats(devRecords, "today", DEV_WS)), ...old.others]);
  assert.deepEqual(merged.hosts?.map(h => [h.label, h.counted, h.reason]), [["dev-box", true, null], ["laptop", false, "unseen"]]);
});

test("508: an agent's read says in plain words which hosts aren't counted and why", () => {
  const lap = stats(devRecords, "today", DEV_WS);
  const seen: UsageSeen = { period: "today", at: new Date(NOW).toISOString(), hosts: [
    { hostId: "h-a", label: "host-a", here: true, reason: null, stats: null },
    { hostId: "h-b", label: "host-b", here: false, reason: null, stats: lap },
    { hostId: "h-c", label: "host-c", here: false, reason: "offline", stats: null },
  ] };
  const fleet = [{ hostId: "h-a", label: "host-a", here: true }, { hostId: "h-b", label: "host-b", here: false },
    { hostId: "h-c", label: "host-c", here: false }, { hostId: "h-d", label: "host-d", here: false }];
  const own = part("h-a", "host-a", true, stats(devRecords, "today", DEV_WS));
  const notes = (now: number, s: UsageSeen | null) =>
    mergeUsageStats([own, ...seenParts(s, "today", now, fleet).others]).hosts?.map(h => [h.label, h.note ?? null]);
  assert.deepEqual(notes(NOW + 60_000, seen), [
    ["host-a", null], ["host-b", null],
    ["host-c", "host-c isn't counted: it was offline in Paseo when the app last read every host."],
    ["host-d", "host-d isn't counted: the app hasn't read it since this host started; opening Follow-up activity in the app reads it."],
  ]);
  assert.deepEqual(notes(NOW + USAGE_SEEN_MS + 1, seen)?.[1], ["host-b",
    `host-b isn't counted: not read in the last 30 min (the app last read it at ${seen.at}); opening Follow-up activity in the app reads it again.`]);
  assert.deepEqual(notes(NOW, null)?.map(n => n[0]), ["host-a", "host-b", "host-c", "host-d"], "with no hand-over, every host the app knows is named");
  assert.equal(mergeUsageStats([own, { ...part("h-b", "host-b", false, null), reason: "unread" }]).hosts?.[1]?.note,
    "host-b isn't counted: the app couldn't read its Follow-up.");
});

test("508: workers never call each other: the page reads each host's own copy and hands the numbers over", () => {
  const page = readFileSync(new URL("../client/activity.tsx", import.meta.url), "utf8");
  assert.match(page, /usageStatsRpc, \{ period, scope: "host" \}/, "each host's own use is read through its own copy");
  assert.match(page, /usageSeenRpc/, "and handed to every other copy");
  assert.ok(PARITY["follow.usage-seen"], "the hand-over is classified for agent parity");
});
