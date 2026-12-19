import { z } from "zod";
import { lazySchema } from "./lazy-schema";

/**
 * Follow-up's GitHub requests (invariant 439, docs/usage.md#github): how many each read path made per bucket, what
 * each account's buckets have left, and the gh commands agents ran. Pure: the usage page, its RPC and tests read the
 * same `githubUsageView(...)`. Counts only: never a URL, a repository, an argument or a response.
 */

/** What a request was for. Tagged where the read starts (server/github-usage.ts `withGithub`); untagged reads are "other". */
export const GITHUB_PATHS = ["pr-check", "pr-read", "branch-rules", "deploy-check", "pr-page", "pr-details", "pr-stats", "compass", "linked", "reviewers", "pr-actions", "issue-reports", "issue-triage", "other"] as const;
export type GithubPath = typeof GITHUB_PATHS[number];
export const PATH_LABEL: Record<GithubPath, string> = {
  "pr-check": "PR status, quick checks",
  "pr-read": "PR status, full reads",
  "branch-rules": "Branch rules",
  "deploy-check": "Deploy check",
  "pr-page": "Pull requests page",
  "pr-details": "PR descriptions and files",
  "pr-stats": "PR statistics",
  compass: "Compass",
  linked: "Linked PR and issue titles",
  reviewers: "Reviewer lists",
  "pr-actions": "Merges, reviews and other actions",
  "issue-reports": "Issue reports",
  "issue-triage": "Issue triage",
  other: "Other",
};
/** GitHub's rate-limit buckets Follow-up shows (`x-ratelimit-resource`); code search counts with search. */
export const GITHUB_BUCKETS = ["core", "graphql", "search"] as const;
export type GithubBucket = typeof GITHUB_BUCKETS[number];
export const BUCKET_LABEL: Record<GithubBucket, string> = { core: "REST", graphql: "GraphQL", search: "Search" };
export const bucketKey = (resource: string): GithubBucket => resource === "graphql" ? "graphql" : resource === "search" || resource === "code_search" ? "search" : "core";
/** Who asked: the developer (a click or an open), an agent's tool, or Follow-up on its own. Background goes last. */
export const PRIORITIES = ["click", "agent", "background"] as const;
export type GithubPriority = typeof PRIORITIES[number];
/** A request's outcome: answered, answered "not modified" (free), failed, or held back by Follow-up (never sent). */
export type Outcome = "ok" | "not-modified" | "failed" | "held";

/** One minute's counts for one (path, bucket, account): `units` is what the bucket was charged (GraphQL points, REST calls). */
export const minuteRowSchema = lazySchema(() => z.object({ m: z.number().int(), path: z.enum(GITHUB_PATHS), bucket: z.enum(GITHUB_BUCKETS), account: z.string().max(80), calls: z.number().int(), units: z.number(), failed: z.number().int(), notModified: z.number().int(), held: z.number().int() }));
export type MinuteRow = z.infer<typeof minuteRowSchema>;
/** One minute's count of an agent gh command (`gh pr view`). */
export const commandRowSchema = lazySchema(() => z.object({ m: z.number().int(), command: z.string().max(40), count: z.number().int() }));
export type CommandRow = z.infer<typeof commandRowSchema>;
/** A bucket as GitHub last reported it in a response's headers. */
export const budgetSchema = lazySchema(() => z.object({ account: z.string().max(80), bucket: z.enum(GITHUB_BUCKETS), limit: z.number(), remaining: z.number(), resetAt: z.number(), at: z.number() }));
export type GithubBudget = z.infer<typeof budgetSchema>;
/**
 * Why a bucket's requests wait, from when and until when: GitHub said it is spent (`spent`) or to slow down
 * (`secondary`), or its tier holds Follow-up's own reads (`reserve`: background waits) or everything but clicks (`critical`).
 */
export const HOLD_REASONS = ["spent", "secondary", "reserve", "critical"] as const;
export type HoldReason = typeof HOLD_REASONS[number];
export const holdSchema = lazySchema(() => z.object({ account: z.string().max(80), bucket: z.enum(GITHUB_BUCKETS), since: z.number(), until: z.number(), reason: z.enum(HOLD_REASONS) }));
export type GithubHold = z.infer<typeof holdSchema>;
/** When a path last got an answer and last failed (epoch ms), per bucket. */
export const pathTimesSchema = lazySchema(() => z.object({ path: z.enum(GITHUB_PATHS), bucket: z.enum(GITHUB_BUCKETS), lastOkAt: z.number().nullable(), lastFailedAt: z.number().nullable() }));
export type PathTimes = z.infer<typeof pathTimesSchema>;
export const HOLD_WORDS: Record<HoldReason, string> = {
  spent: "GitHub's limit is used up",
  secondary: "GitHub asked Follow-up to slow down",
  reserve: "Under 20% left: Follow-up's own reads wait",
  critical: "Under 100 left: only your clicks go",
};

/** One path's share of a bucket in the last hour that warrants a warning. */
export const WARN_SHARE = 0.2;
export const HOUR_MS = 3_600_000;
export const KEEP_MS = 24 * HOUR_MS;

/**
 * The tier a bucket is in, like the poller's (shared/poll.ts budgetTier): `reserve` under 20% left holds Follow-up's
 * background reads, `critical` under 100 holds agent tools too; the developer's clicks always go while GitHub answers.
 */
export const LOW_SHARE = 0.4, RESERVE_SHARE = 0.2, CRITICAL_LEFT = 100;
export type Tier = "normal" | "low" | "reserve" | "critical";
export function tierOf(b: Pick<GithubBudget, "limit" | "remaining" | "resetAt"> | null | undefined, now: number): Tier {
  if (!b || now >= b.resetAt || !(b.limit > 0)) return "normal";
  return b.remaining < CRITICAL_LEFT ? "critical" : b.remaining < b.limit * RESERVE_SHARE ? "reserve" : b.remaining < b.limit * LOW_SHARE ? "low" : "normal";
}
/** Whether a request of this priority waits for the reset in this tier. */
export const holds = (tier: Tier, priority: GithubPriority): boolean => tier === "critical" ? priority !== "click" : tier === "reserve" ? priority === "background" : false;

export const githubUsageSchema = lazySchema(() => z.object({
  /** Each account's buckets as GitHub last reported them. */
  accounts: z.array(z.object({ account: z.string(), buckets: z.array(z.object({ bucket: z.enum(GITHUB_BUCKETS), limit: z.number(), remaining: z.number(), resetAt: z.number(), tier: z.enum(["normal", "low", "reserve", "critical"]),
    /** What holds this bucket's requests now, or null when they go. */
    hold: z.object({ since: z.number(), until: z.number(), reason: z.enum(HOLD_REASONS), words: z.string() }).nullable() })) })),
  /** Last hour, per path and bucket, most first. `share`: of the bucket's limit. */
  paths: z.array(z.object({ path: z.enum(GITHUB_PATHS), label: z.string(), bucket: z.enum(GITHUB_BUCKETS), calls: z.number().int(), units: z.number(), failed: z.number().int(), notModified: z.number().int(), held: z.number().int(), share: z.number(), lastOkAt: z.number().nullable(), lastFailedAt: z.number().nullable() })),
  /** Paths over WARN_SHARE of a bucket in the last hour, as sentences. */
  warnings: z.array(z.string()),
  /** Agents' gh commands in the last hour, most first; null when none were counted yet. */
  commands: z.array(z.object({ command: z.string(), count: z.number().int() })),
  /** Totals for the last 24 hours. */
  day: z.object({ calls: z.number().int(), failed: z.number().int(), notModified: z.number().int(), held: z.number().int() }),
  /** The last 24 hours per bucket, one entry per hour that saw a request (`h`: the hour's start, epoch ms), oldest first. */
  hours: z.array(z.object({ bucket: z.enum(GITHUB_BUCKETS), h: z.number(), calls: z.number().int(), units: z.number(), failed: z.number().int() })),
  since: z.number().nullable(),
}));
export type GithubUsageView = z.infer<typeof githubUsageSchema>;

const pct = (share: number) => `${Math.round(share * 100)}%`;
export const countWords = (n: number) => n.toLocaleString("en-US");

/** The page's GitHub section from the kept minutes, budgets and command counts. */
export function githubUsageView(rows: readonly MinuteRow[], budgets: readonly GithubBudget[], commands: readonly CommandRow[], now: number, extra: { holds?: readonly GithubHold[]; times?: readonly PathTimes[] } = {}): GithubUsageView {
  const hourFrom = Math.floor((now - HOUR_MS) / 60_000), dayFrom = Math.floor((now - KEEP_MS) / 60_000);
  const limitOf = (bucket: GithubBucket) => Math.max(0, ...budgets.filter(b => b.bucket === bucket).map(b => b.limit)) || (bucket === "search" ? 30 * 60 : 5000);
  const per = new Map<string, GithubUsageView["paths"][number]>();
  const day = { calls: 0, failed: 0, notModified: 0, held: 0 };
  const hours = new Map<string, GithubUsageView["hours"][number]>();
  const timeOf = (path: GithubPath, bucket: GithubBucket) => extra.times?.find(t => t.path === path && t.bucket === bucket);
  let since: number | null = null;
  for (const r of rows) {
    if (r.m < dayFrom) continue;
    since = since === null ? r.m * 60_000 : Math.min(since, r.m * 60_000);
    day.calls += r.calls; day.failed += r.failed; day.notModified += r.notModified; day.held += r.held;
    const h = Math.floor(r.m / 60) * HOUR_MS, hk = `${r.bucket}|${h}`;
    const hour = hours.get(hk) ?? { bucket: r.bucket, h, calls: 0, units: 0, failed: 0 };
    hour.calls += r.calls; hour.units += r.units; hour.failed += r.failed; hours.set(hk, hour);
    if (r.m < hourFrom) continue;
    const key = `${r.path}|${r.bucket}`;
    const p = per.get(key) ?? { path: r.path, label: PATH_LABEL[r.path], bucket: r.bucket, calls: 0, units: 0, failed: 0, notModified: 0, held: 0, share: 0, lastOkAt: timeOf(r.path, r.bucket)?.lastOkAt ?? null, lastFailedAt: timeOf(r.path, r.bucket)?.lastFailedAt ?? null };
    p.calls += r.calls; p.units += r.units; p.failed += r.failed; p.notModified += r.notModified; p.held += r.held;
    per.set(key, p);
  }
  const paths = [...per.values()].map(p => ({ ...p, units: Math.round(p.units * 10) / 10, share: p.units / limitOf(p.bucket) })).sort((a, b) => b.share - a.share || b.calls - a.calls || a.label.localeCompare(b.label));
  const warnings = paths.filter(p => p.share > WARN_SHARE).map(p => `${p.label} used ${pct(p.share)} of the ${BUCKET_LABEL[p.bucket]} limit in the last hour${p.failed ? `; ${countWords(p.failed)} of its requests failed` : ""}.`);
  const counts = new Map<string, number>();
  for (const c of commands) if (c.m >= hourFrom) counts.set(c.command, (counts.get(c.command) ?? 0) + c.count);
  const byAccount = new Map<string, GithubUsageView["accounts"][number]["buckets"]>();
  for (const b of [...budgets].sort((x, y) => GITHUB_BUCKETS.indexOf(x.bucket) - GITHUB_BUCKETS.indexOf(y.bucket))) {
    const reset = now >= b.resetAt;
    const held = extra.holds?.filter(x => x.account === b.account && x.bucket === b.bucket && x.until > now).sort((x, y) => y.until - x.until)[0];
    const list = byAccount.get(b.account) ?? []; list.push({ bucket: b.bucket, limit: b.limit, remaining: reset ? b.limit : b.remaining, resetAt: b.resetAt, tier: tierOf(b, now), hold: held ? { since: held.since, until: held.until, reason: held.reason, words: HOLD_WORDS[held.reason] } : null }); byAccount.set(b.account, list);
  }
  return {
    accounts: [...byAccount].sort(([a], [b]) => a.localeCompare(b)).map(([account, buckets]) => ({ account, buckets })),
    paths, warnings,
    commands: [...counts].map(([command, count]) => ({ command, count })).sort((a, b) => b.count - a.count || a.command.localeCompare(b.command)),
    day, since,
    hours: [...hours.values()].map(x => ({ ...x, units: Math.round(x.units * 10) / 10 })).sort((a, b) => a.h - b.h || GITHUB_BUCKETS.indexOf(a.bucket) - GITHUB_BUCKETS.indexOf(b.bucket)),
  };
}
/** "4,120 of 5,000 left" for a bucket. */
export const leftWords = (b: { remaining: number; limit: number }) => `${countWords(Math.max(0, b.remaining))} of ${countWords(b.limit)} left`;
/** A path row's detail: what failed, came back unchanged or waited. */
export function pathDetail(p: Pick<GithubUsageView["paths"][number], "failed" | "notModified" | "held">): string {
  return [p.failed ? `${countWords(p.failed)} failed` : null, p.notModified ? `${countWords(p.notModified)} unchanged (free)` : null, p.held ? `${countWords(p.held)} waited for the limit` : null].filter(Boolean).join(" · ");
}
