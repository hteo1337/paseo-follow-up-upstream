import { z } from "zod";
import { lazySchema } from "./lazy-schema";
import { english, type Tr } from "./i18n";
import type { ListSnapshot } from "./list";

/**
 * A repository's merge queue (invariant 829, `merge-uses-the-repo-merge-queue`): Graphite's or GitHub's, how Follow-up
 * knows it, and where one PR stands in it. Every surface that merges or shows a PR's merge reads this module, so the
 * Merge button, the row, the pane head, the hover preview, Needs you and the agent tools all agree.
 *
 * How Follow-up knows (docs/prs.md#merge-queues):
 * - GitHub's own queue: the repository's `mergeQueue` (GraphQL), read with the PR. Reliable.
 * - Graphite's queue: Graphite publishes no API for its queue settings (the CLI's token reaches only merge and
 *   mergeability). Its documented way in is a GitHub label the repository's queue watches. Follow-up looks for that
 *   label on GitHub (`graphiteLabelOf`): a heuristic, said as one in Settings, and the developer's setting overrides it.
 * - Nothing found: Merge merges as before.
 *
 * 2026-12-15, the developer: "make sure that if I have a graphite merge queue turned on, it uses that, maybe even
 * displays it somehow ... just figure out how to read these settings for the user".
 */
export const QUEUE_KINDS = ["none", "github", "graphite"] as const;
export type QueueKind = typeof QUEUE_KINDS[number];
const labelSchema = lazySchema(() => z.string().trim().min(1).max(50));
/** The developer's setting for one repository (Settings → Pull requests, `set_pr_workflow` `mergeQueue`); absent: detect. */
export const mergeQueueSettingSchema = lazySchema(() => z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("none") }),
  z.strictObject({ kind: z.literal("github") }),
  z.strictObject({ kind: z.literal("graphite"), label: labelSchema }),
]));
export type MergeQueueSetting = z.infer<typeof mergeQueueSettingSchema>;
/** What a repository merges through, as resolved: `from` says how it's known (Settings shows it). */
export const repoQueueSchema = lazySchema(() => z.object({
  kind: z.enum(QUEUE_KINDS),
  /** Graphite's queue label (the way in). */
  label: z.string().nullable().default(null),
  /** setting: the developer's; github: GitHub reports its queue; label: a label found on GitHub (heuristic); none: nothing found. */
  from: z.enum(["setting", "github", "label", "none"]),
}));
export type RepoQueue = z.infer<typeof repoQueueSchema>;
export const NO_QUEUE: RepoQueue = { kind: "none", label: null, from: "none" };
/** Graphite's default label, and what its settings page suggests. */
export const GRAPHITE_DEFAULT_LABEL = "merge-queue";

/** One label as GitHub lists it (the repository's labels matching "queue"). */
export type RepoLabel = { name: string; description?: string | null };
const QUEUE_NAME = /^(graphite[\s_:/-]*)?merge[\s_-]*queue$/i;
/**
 * The repository's Graphite queue label among its GitHub labels: one that says Graphite in its description, else one
 * named like a merge queue label ("merge-queue", "merge queue", "graphite-merge-queue"). Null: none found.
 */
export function graphiteLabelOf(labels: readonly RepoLabel[] | null | undefined): string | null {
  const list = (labels ?? []).filter(l => typeof l?.name === "string" && l.name.trim());
  const described = list.find(l => /graphite/i.test(l.description ?? "") && /queue/i.test(`${l.name} ${l.description ?? ""}`));
  return (described ?? list.find(l => QUEUE_NAME.test(l.name.trim())))?.name ?? null;
}

/**
 * The queue a repository uses: the developer's setting first, then GitHub's own queue (reliable), then, where the
 * repository ships through Graphite, its queue label found on GitHub. GitHub's and Graphite's queues don't run
 * together (Graphite's docs), so one repository has at most one.
 */
export function resolveQueue(o: { setting?: MergeQueueSetting | null; githubQueue?: boolean; labels?: readonly RepoLabel[] | null; graphite: boolean }): RepoQueue {
  // GitHub enforces its own queue: a merge into that repository goes through it whatever is saved here (`gh pr merge`
  // enqueues; only an admin bypass skips it), so "No queue" can't turn it off, and a merge is never recorded as done
  // when GitHub only queued it.
  if (o.githubQueue && o.setting?.kind === "none") return { kind: "github", label: null, from: "github" };
  if (o.setting) return o.setting.kind === "graphite" ? { kind: "graphite", label: o.setting.label, from: "setting" } : { kind: o.setting.kind, label: null, from: "setting" };
  if (o.githubQueue) return { kind: "github", label: null, from: "github" };
  const label = o.graphite ? graphiteLabelOf(o.labels) : null;
  return label ? { kind: "graphite", label, from: "label" } : NO_QUEUE;
}

/**
 * A stored snapshot's queue under a changed setting, from what its last read found (invariant 829): GitHub's queue
 * (its merge settings, or a read that found it) and a Graphite label the read guessed. A label guessed before an
 * override was saved isn't kept, so clearing that override waits for the next full read to guess it again.
 */
export function requeue(s: { queue?: RepoQueue | null; repoMerge?: { mergeQueue?: boolean } | null; prWorkflow?: string | null }, setting: MergeQueueSetting | null): RepoQueue {
  const githubQueue = !!s.repoMerge?.mergeQueue || s.queue?.kind === "github" && s.queue.from === "github";
  const label = s.queue?.from === "label" ? s.queue.label : null;
  return resolveQueue({ setting, githubQueue, labels: label ? [{ name: label, description: "Graphite merge queue" }] : null, graphite: s.prWorkflow === "graphite" });
}

/** GitHub's merge queue entry for a PR (`PullRequest.mergeQueueEntry`). */
export const queueEntrySchema = lazySchema(() => z.object({ position: z.number().int().nonnegative(), state: z.string() }));
/** The PR's latest queue and label events (newest last): how a removal and its reason are known. */
export const queueEventSchema = lazySchema(() => z.object({
  kind: z.enum(["added", "removed", "labeled", "unlabeled"]),
  at: z.string(),
  reason: z.string().max(300).optional(),
  label: z.string().max(100).optional(),
  /** Who did it: a bot (Graphite's app, GitHub's queue) or a person. */
  bot: z.boolean().optional(),
}));
export type QueueEvent = z.infer<typeof queueEventSchema>;
/** GitHub's timeline nodes (`queueEvents` in the read) as queue events, newest last. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const EVENT_KINDS: Record<string, QueueEvent["kind"]> = { AddedToMergeQueueEvent: "added", RemovedFromMergeQueueEvent: "removed", LabeledEvent: "labeled", UnlabeledEvent: "unlabeled" };
export function queueEventsOf(nodes: readonly any[]): QueueEvent[] {
  return nodes.flatMap((n: any): QueueEvent[] => {
    const kind = EVENT_KINDS[n?.__typename]; if (!kind || typeof n.createdAt !== "string") return [];
    return [{ kind, at: n.createdAt, ...(typeof n.reason === "string" && n.reason ? { reason: n.reason.slice(0, 300) } : {}),
      ...(typeof n.label?.name === "string" ? { label: n.label.name.slice(0, 100) } : {}), ...(n.actor ? { bot: n.actor.__typename === "Bot" } : {}) }];
  }).slice(-10);
}

/** What a read knows about one PR's place in a queue. */
export type QueueFacts = {
  open: boolean; inMergeQueue?: boolean; entry?: { position: number; state: string } | null;
  labels?: readonly string[] | null; events?: readonly QueueEvent[] | null; graphiteStatus?: string | null;
};
export type QueueState = { state: "queued"; position: number | null } | { state: "merging" } | { state: "removed"; reason: string | null; at: string };

/** A removal older than this stops showing (the PR reads as it is). */
export const REMOVED_SHOWN_MS = 3 * 24 * 3600_000;
const sameLabel = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** Graphite's mergeability states that say why its queue let a PR go (the CLI's own list). */
const GRAPHITE_REASON: Record<string, "checks" | "conflicts" | "required" | "changes"> = {
  FAILED_MQ_ENTRY_AT_CURRENT_HEAD: "checks", FAILURE_HANDLING: "checks", MERGE_CONFLICTS: "conflicts", FAILING_REQUIRED: "required", CHANGES_REQUESTED: "changes",
};

/**
 * Where one PR stands in its repository's queue, from the last read; null when it isn't in one and wasn't just
 * removed. GitHub: `isInMergeQueue` and its entry (position 1 being merged reads Merging); a removal from the queue's
 * own event, with GitHub's reason. Graphite: the queue label on the PR (Graphite takes it off when the PR leaves its
 * queue), Merging while Graphite rebases it; a removal is the label taken off by a bot, with Graphite's reason.
 */
export function queueState(f: QueueFacts, q: RepoQueue | null | undefined, now = Date.now()): QueueState | null {
  if (!f.open || !q || q.kind === "none") return null;
  const recent = (e: QueueEvent | undefined) => !!e && now - Date.parse(e.at) <= REMOVED_SHOWN_MS;
  if (q.kind === "github") {
    const e = f.entry ?? null;
    if (f.inMergeQueue || e) return e && (e.state === "LOCKED" || e.position <= 1 && e.state !== "QUEUED") ? { state: "merging" } : { state: "queued", position: e?.position ? e.position : null };
    const last = [...f.events ?? []].reverse().find(x => x.kind === "added" || x.kind === "removed");
    return last?.kind === "removed" && recent(last) ? { state: "removed", reason: last.reason?.trim() || null, at: last.at } : null;
  }
  const label = q.label;
  if (label && (f.labels ?? []).some(l => sameLabel(l, label))) return f.graphiteStatus === "REBASING" ? { state: "merging" } : { state: "queued", position: null };
  const last = label ? [...f.events ?? []].reverse().find(x => (x.kind === "labeled" || x.kind === "unlabeled") && !!x.label && sameLabel(x.label, label)) : undefined;
  if (last?.kind === "unlabeled" && last.bot && recent(last)) return { state: "removed", reason: GRAPHITE_REASON[f.graphiteStatus ?? ""] ?? null, at: last.at };
  return null;
}
/** In the queue now (queued or merging). */
export const inQueue = (s: QueueState | null): boolean => s?.state === "queued" || s?.state === "merging";

/** "1st", "2nd", "3rd", "4th" in the UI's language (English ordinals by default). */
export function ordinal(n: number, t: Tr = english, locale = "en"): string {
  let form: string;
  try { form = new Intl.PluralRules(locale, { type: "ordinal" }).select(n); } catch { form = "other"; }
  const key = form === "one" ? "prs.queue.ordinal.one" : form === "two" ? "prs.queue.ordinal.two" : form === "few" ? "prs.queue.ordinal.few" : "prs.queue.ordinal.other";
  return t(key, { n });
}
/** A PR's queue state in words, with its tone: "Queued, 3rd", "Merging", "Removed from queue: merge conflicts". */
export function queueWords(s: QueueState, t: Tr = english): { text: string; tone: "muted" | "danger" } {
  if (s.state === "merging") return { text: t("prs.queue.merging"), tone: "muted" };
  if (s.state === "queued") return { text: s.position ? t("prs.queue.queuedAt", { position: ordinal(s.position, t) }) : t("prs.queue.queued"), tone: "muted" };
  const reason = s.reason ? (["checks", "conflicts", "required", "changes"].includes(s.reason) ? t(`prs.queue.reason.${s.reason as "checks" | "conflicts" | "required" | "changes"}`) : s.reason) : null;
  return { text: reason ? t("prs.queue.removedBecause", { reason }) : t("prs.queue.removed"), tone: "danger" };
}

/** Merge's words on a queued repository: "Add to merge queue", "Add 3 to merge queue" (the scope is in the label). */
export function queueButton(count: number, t: Tr = english): string {
  return count > 1 ? t("prs.queue.addCount", { count }) : t("prs.queue.add");
}

/**
 * Whether Settings draws a repository's Merge queue line: only where a queue was found or the developer set one, so a
 * long list of repositories without queues stays one row each ("Set merge queue…" opens it elsewhere).
 */
export const queueLineShown = (row: { queue: RepoQueue | null; queueSetting: MergeQueueSetting | null }): boolean =>
  !!row.queueSetting || !!row.queue && row.queue.kind !== "none";

/** The Settings line for a repository: "Merge queue: Graphite, label merge-queue", with how it's known. */
export function queueSettingsLine(q: RepoQueue, t: Tr = english): { text: string; from: string } {
  const text = q.kind === "graphite" ? t("prs.queue.settings.graphite", { label: q.label ?? GRAPHITE_DEFAULT_LABEL }) : q.kind === "github" ? t("prs.queue.settings.github") : t("prs.queue.settings.none");
  const from = q.from === "setting" ? t("prs.queue.settings.fromSetting") : q.from === "github" ? t("prs.queue.settings.fromGithub") : q.from === "label" ? t("prs.queue.settings.fromLabel") : t("prs.queue.settings.fromNone");
  return { text, from };
}

/**
 * The merge queue a PR's repository uses (invariant 829): what the read resolved, else (a snapshot from before 2.9)
 * GitHub's queue as the repository's merge settings report it.
 */
export function prQueue(s: Pick<ListSnapshot, "queue" | "repoMerge"> | null | undefined): RepoQueue {
  return s?.queue ?? (s?.repoMerge?.mergeQueue ? { kind: "github", label: null, from: "github" } : NO_QUEUE);
}
/** Where a PR stands in its repository's queue, from its last read. */
export function prQueueState(pr: { snapshot: ListSnapshot | null }, now = Date.now()): QueueState | null {
  const s = pr.snapshot;
  if (!s) return null;
  return queueState({ open: s.state === "OPEN", inMergeQueue: s.inMergeQueue, entry: s.queueEntry, labels: s.labels, events: s.queueEvents, graphiteStatus: s.graphiteMergeStatus }, prQueue(s), now);
}
