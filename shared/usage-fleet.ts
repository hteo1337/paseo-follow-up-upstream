import { z } from "zod";
import { autosendAction, HEAVY_MIN_TOKENS, HEAVY_SHARE, usageStatsSchema, type Bucket, type FeatureLine, type HostPart, type UsageHost, type UsageStats, type WorkspaceShare } from "./usage-stats";
import { lazySchema } from "./lazy-schema";

/**
 * the-usage-page-sums-every-host (AGENTS.md invariant 508). Each host records its own model use (it's that machine's
 * login, invariant 203) and its worker answers only for itself; the usage page is an interface, so with two hosts or
 * more it shows every host's use summed, the way Home's lists are merged (invariant 402). The app reads each host's own
 * numbers through that host's copy (`follow.usage-stats` with `scope: "host"`) and hands them to the mounted copy's
 * Activity read (`hosts`), which merges them with `mergeUsageStats`, so the headline, the tiles, What it did and the
 * bars all count every host. It hands every other copy the same (`follow.usage-seen`), so an agent's `usage_stats` or
 * `activity` on any host reads the same sums, with when each other host was last seen. The 5-hour share counts only
 * the hosts on the mounted host's meter account; budget guards stay per host. Pure: the page, the RPCs and tests share it.
 */

/** The most hosts one read carries: far above any developer's machines. */
export const USAGE_HOSTS_MAX = 32;
/** An agent's read counts another host's numbers the app handed over for this long; older, it's named as not seen. */
export const USAGE_SEEN_MS = 30 * 60_000;

/** One host as the app hands it over: its own numbers, or why there are none. The receiving host's entry has `here`. */
export const usageHostInputSchema = lazySchema(() => z.object({
  hostId: z.string(), label: z.string(), here: z.boolean(),
  reason: z.enum(["offline", "unread"]).nullable(),
  stats: usageStatsSchema.nullable(),
}));
export type UsageHostInput = z.infer<typeof usageHostInputSchema>;
export const usageHostsSchema = lazySchema(() => z.array(usageHostInputSchema).max(USAGE_HOSTS_MAX));

/** The app's hand-over to one copy (`follow.usage-seen`): every host for one period, this one marked `here`. */
export const usageSeenSchema = lazySchema(() => z.object({ period: usageStatsSchema.shape.period, at: z.string(), hosts: usageHostsSchema }));
export type UsageSeen = z.infer<typeof usageSeenSchema>;

/**
 * A host's numbers, with where they came from. `readAt`: for a host not counted because its numbers are too old, when
 * the app last read it (absent: never read since this host started).
 */
export type HostUsage = { hostId: string; label: string; here: boolean; stats: UsageStats | null; reason: UsageHost["reason"]; seenAt: string | null; readAt?: string | null };

/** Why a host isn't counted, in plain words for an agent's read (the page says it through the text layer). */
export function hostNote(p: Pick<HostUsage, "label" | "reason" | "readAt">): string {
  const why = p.reason === "offline" ? "it was offline in Paseo when the app last read every host"
    : p.reason === "unseen" ? (p.readAt ? `not read in the last ${USAGE_SEEN_MS / 60_000} min (the app last read it at ${p.readAt}); opening Follow-up activity in the app reads it again`
      : "the app hasn't read it since this host started; opening Follow-up activity in the app reads it")
    : "the app couldn't read its Follow-up";
  return `${p.label} isn't counted: ${why}.`;
}

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
const sumCost = (xs: readonly (number | null)[]) => { const c = xs.filter((v): v is number => v !== null); return c.length ? sum(c) : null; };

/**
 * One page over every host. `parts` in Paseo's host order; the mounted host's entry (`here`) sets everything that is
 * about this machine or this moment: the period's range and buckets, the meter, the clock, the switches. With one host
 * counted and no other named, its own stats come back unchanged.
 */
export function mergeUsageStats(parts: readonly HostUsage[]): UsageStats {
  const lead = parts.find(p => p.here && p.stats) ?? parts.find(p => p.stats);
  if (!lead?.stats) throw new Error("mergeUsageStats needs the mounted host's own numbers");
  const own = lead.stats;
  if (parts.length < 2) return own;
  const counted = [lead, ...parts.filter(p => p !== lead && p.stats)] as (HostUsage & { stats: UsageStats })[];
  const all = counted.map(p => p.stats);

  const tokens = sum(all.map(s => s.tokens)), calls = sum(all.map(s => s.calls));
  const features = mergeFeatures(counted, tokens);
  const buckets = mergeBuckets(own, counted);
  return {
    ...own,
    tokens, calls, costUsd: sumCost(all.map(s => s.costUsd)), uncosted: sum(all.map(s => s.uncosted ?? 0)),
    unknown: sum(all.map(s => s.unknown)), byItself: sum(all.map(s => s.byItself)),
    held: { ceiling: sum(all.map(s => s.held.ceiling)), usage: sum(all.map(s => s.held.usage)), paced: sum(all.map(s => s.held.paced)) },
    limit: mergeLimit(own, all),
    features, buckets,
    busiest: mergeBusiest(own, all, buckets, tokens),
    idle: [...new Map(all.flatMap(s => s.idle).map(i => [i.feature, i])).values()],
    first: all.map(s => s.first).filter((v): v is string => !!v).sort()[0] ?? null,
    recordedSince: mergeRecordedSince(all),
    ...mergeAverage(own, all),
    hosts: parts.map(p => ({ hostId: p.hostId, label: p.label, here: p.here, counted: !!p.stats, reason: p.stats ? null : p.reason ?? "unread",
      tokens: p.stats?.tokens ?? 0, calls: p.stats?.calls ?? 0, costUsd: p.stats?.costUsd ?? null, seenAt: p.stats ? p.seenAt : null,
      note: p.stats ? null : hostNote({ label: p.label, reason: p.reason ?? "unread", readAt: p.readAt ?? null }) })),
  };
}

function mergeFeatures(counted: readonly (HostUsage & { stats: UsageStats })[], total: number): FeatureLine[] {
  const by = new Map<string, { host: HostUsage; line: FeatureLine }[]>();
  for (const p of counted) for (const line of p.stats.features) by.set(line.feature, [...(by.get(line.feature) ?? []), { host: p, line }]);
  return [...by.values()].map((lines): FeatureLine => {
    const first = lines[0]!.line;
    const t = sum(lines.map(l => l.line.tokens));
    const share = total ? t / total : 0;
    const heavy = share >= HEAVY_SHARE && t >= HEAVY_MIN_TOKENS;
    // Models: the biggest host's order first, then any the others add.
    const models = [...new Set([...lines].sort((a, b) => b.line.tokens - a.line.tokens).flatMap(l => l.line.models))];
    const workspaces: WorkspaceShare[] = lines.flatMap(l => l.line.workspaces.map(w => ({ ...w, hostId: l.host.hostId, host: l.host.label })))
      .sort((a, b) => b.tokens - a.tokens || b.calls - a.calls);
    // The switch is the developer's (the same on every host, invariant 481): the mounted host's says it.
    const off = first.switch && !first.switch.on;
    const offSince = off ? lines.map(l => l.line.offSince).filter((v): v is string => !!v).sort().at(-1) ?? null : null;
    const hosts: HostPart[] = lines.map(l => ({ hostId: l.host.hostId, label: l.host.label, tokens: l.line.tokens, calls: l.line.calls }));
    return { ...first, tokens: t, calls: sum(lines.map(l => l.line.calls)), unknown: sum(lines.map(l => l.line.unknown)), estimated: sum(lines.map(l => l.line.estimated)),
      byItself: sum(lines.map(l => l.line.byItself)), costUsd: sumCost(lines.map(l => l.line.costUsd)), uncosted: sum(lines.map(l => l.line.uncosted ?? 0)),
      share, models, heavy, offSince, workspaces, hosts, tip: mergeTip(lines.map(l => l.line), heavy, share, !!offSince) };
  }).sort((a, b) => b.tokens - a.tokens || b.calls - a.calls);
}

/**
 * A summed line's tip: the first host's that has one (the settings it changes are the same everywhere), shown only
 * while the summed line still earns it. Auto-send's button covers every host's workspaces, each written on its own host.
 */
function mergeTip(lines: readonly FeatureLine[], heavy: boolean, share: number, off: boolean): FeatureLine["tip"] {
  const f = lines[0]!.feature;
  if (off || !(heavy || f === "autosend" && share >= 0.5)) return null;
  const tip = lines.map(l => l.tip).find(t => !!t) ?? null;
  if (!tip || tip.action?.kind !== "autosend") return tip;
  const on = tip.action.on;
  const ids = [...new Set(lines.flatMap(l => l.tip?.action?.kind === "autosend" && l.tip.action.on === on ? l.tip.action.workspaceIds : []))];
  return { ...tip, action: autosendAction(on, ids) };
}

/** The mounted host's bars, with every other host's tokens laid into the bar their time falls in. */
function mergeBuckets(own: UsageStats, counted: readonly { stats: UsageStats }[]): Bucket[] {
  const frame = own.buckets.map(b => ({ ...b, from: b.from, at: Date.parse(b.from), parts: new Map<string, number>(b.top ? [[b.top, b.tokens]] : []) }));
  for (const s of counted.map(c => c.stats)) {
    if (s === own) continue;
    for (const b of s.buckets) {
      if (!b.tokens) continue;
      const at = Date.parse(b.from);
      const into = [...frame].reverse().find(x => x.at <= at + s.bucketMs / 2) ?? frame[0];
      if (!into) continue;
      into.tokens += b.tokens;
      if (b.top) into.parts.set(b.top, (into.parts.get(b.top) ?? 0) + b.tokens);
    }
  }
  return frame.map(b => ({ from: b.from, tokens: b.tokens, top: ([...b.parts.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? b.top) as Bucket["top"] }));
}

/** The busiest stretch: each host's own candidate, measured again over the summed bars; named only when it stands out. */
function mergeBusiest(own: UsageStats, all: readonly UsageStats[], buckets: readonly Bucket[], tokens: number): UsageStats["busiest"] {
  let best: UsageStats["busiest"] = null;
  for (const c of all.map(s => s.busiest).filter((b): b is NonNullable<UsageStats["busiest"]> => !!b)) {
    const from = Date.parse(c.from), to = Date.parse(c.to);
    const t = sum(buckets.filter(b => { const at = Date.parse(b.from); return at >= from && at < to; }).map(b => b.tokens));
    if (!best || t > best.tokens) best = { ...c, tokens: Math.max(t, c.tokens) };
  }
  return best && best.tokens >= tokens / 3 && own.buckets.length >= 3 ? best : null;
}

/**
 * The 5-hour share counts the hosts on the mounted host's meter account: Follow-up's cost over every Claude call on
 * those machines (the meter is the account's, wherever it was spent). Another account's host isn't on that meter.
 */
function mergeLimit(own: UsageStats, all: readonly UsageStats[]): UsageStats["limit"] {
  const l = own.limit;
  if (!l) return null;
  const same = all.map(s => s.limit).filter((x): x is NonNullable<UsageStats["limit"]> => !!x && x.account === l.account);
  const ours = sum(same.map(x => x.ourCostUsd)), machine = sum(same.map(x => x.machineCostUsd));
  return { ...l, ourCostUsd: ours, machineCostUsd: machine, uncosted: sum(same.map(x => x.uncosted)),
    ourPct: machine > 0 ? Math.min(l.windowPct, l.windowPct * ours / machine) : l.ourPct };
}

/** A quiet install's "since Tuesday" holds only while no host recorded before it. */
function mergeRecordedSince(all: readonly UsageStats[]): string | null {
  const recorded = all.filter(s => s.first);
  if (recorded.some(s => !s.recordedSince)) return null;
  return recorded.map(s => s.recordedSince!).sort()[0] ?? null;
}

/** "N times an average day" over every host: today's sum over the average days' sum; unknown if any host can't say. */
function mergeAverage(own: UsageStats, all: readonly UsageStats[]): Pick<UsageStats, "vsAverage" | "averageDay"> {
  if (own.period !== "today") return { vsAverage: null, averageDay: null };
  const used = all.filter(s => s.calls || s.first);
  if (!used.length || used.some(s => s.averageDay === undefined || s.averageDay === null)) return { vsAverage: null, averageDay: null };
  const average = sum(used.map(s => s.averageDay!));
  return { vsAverage: average > 0 ? sum(used.map(s => s.tokens)) / average : null, averageDay: average };
}

/**
 * The other hosts an agent's read can count: the app's last hand-over for the period, while it's fresh. `fleet`: every
 * host with Follow-up as the app last told this one (shared/hosts-seen.ts); one the hand-over doesn't carry is named as
 * never read, so a read never leaves a host out silently.
 */
export function seenParts(seen: UsageSeen | null, period: UsageStats["period"], now: number,
  fleet: readonly { hostId: string; label: string; here: boolean }[] = []): { here: { hostId: string; label: string } | null; others: HostUsage[] } {
  const handed = seen && seen.period === period ? seen : null;
  const fresh = !!handed && now - Date.parse(handed.at) <= USAGE_SEEN_MS;
  const hereEntry = handed?.hosts.find(h => h.here) ?? fleet.find(h => h.here) ?? null;
  const others: HostUsage[] = (handed?.hosts ?? []).filter(h => !h.here).map(h => ({ hostId: h.hostId, label: h.label, here: false,
    stats: fresh ? h.stats : null, reason: fresh ? h.reason : "unseen" as const, seenAt: fresh && h.stats ? handed!.at : null,
    readAt: fresh ? null : handed!.at }));
  for (const h of fleet) if (!h.here && h.hostId !== hereEntry?.hostId && !others.some(o => o.hostId === h.hostId))
    others.push({ hostId: h.hostId, label: h.label, here: false, stats: null, reason: "unseen", seenAt: null, readAt: null });
  return { here: hereEntry ? { hostId: hereEntry.hostId, label: hereEntry.label } : null, others };
}
