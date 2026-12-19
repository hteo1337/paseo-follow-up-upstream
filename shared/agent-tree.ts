/**
 * The agents pill and the tree it opens (docs/client.md#the-agents-pill, invariant `the-agents-pill-counts-the-whole-tree`).
 * Pure: the pill, its popover and the `agent_tree` tool build their words from the same functions, so they never
 * disagree.
 *
 * Paseo's own words, marks and order (its sidebar status groups, `track-presentation.ts`): needs input, failed,
 * working, waiting; a tree where nothing is happening names what it opens ("9 subagents"). Unlike Paseo's pill, the
 * counts cover every level under the chat, not only its direct children.
 */
import { english, type Tr } from "./i18n";

export type TreeState = "needs_input" | "failed" | "working" | "waiting" | "done";
/** The states that earn a mark and a count, in Paseo's order. */
export type LiveState = Exclude<TreeState, "done">;
export const STATE_ORDER: readonly TreeState[] = ["needs_input", "failed", "working", "waiting", "done"];
export const LIVE_STATES: readonly LiveState[] = ["needs_input", "failed", "working", "waiting"];

/** One agent under the chat, with what the tree draws about it. */
export type TreeAgent = {
  agentId: string;
  parentAgentId: string;
  title: string | null;
  /** Paseo's status: initializing, idle, running, error, closed. */
  status: string;
  /** Shells and monitors left running after its turn. */
  backgroundWork?: number;
  /** A pending permission prompt (its words when known, else true). */
  asking?: string | boolean | null;
  /** The workspace it runs in, when it isn't this chat's (a title, or its id when no title is known). */
  elsewhere?: string | null;
  workspaceId?: string | null;
  lastActivityAt: string | null;
  /** What it is doing now, from the cheapest source that has one (server/agent-tree-lines.ts). */
  line?: string | null;
};

/** Paseo's state rule (`deriveAgentStateBucket`), with a pending permission as "needs input" first. */
export function stateOf(a: Pick<TreeAgent, "status" | "backgroundWork" | "asking">): TreeState {
  if (a.asking) return "needs_input";
  if (a.status === "error") return "failed";
  if (a.status === "running" || a.status === "initializing") return "working";
  if ((a.backgroundWork ?? 0) > 0) return "waiting";
  return "done";
}

/** How many agents under a chat are in each live state, at every depth, and how many there are in all. */
export type TreeCounts = Partial<Record<LiveState, number>> & { all: number };

export function countStates(agents: readonly Pick<TreeAgent, "status" | "backgroundWork" | "asking">[]): TreeCounts {
  const out: TreeCounts = { all: agents.length };
  for (const a of agents) { const s = stateOf(a); if (s !== "done") out[s] = (out[s] ?? 0) + 1; }
  return out;
}

/** The counts with this chat's own ask added as one more "needs input": the ask is the chat asking the developer. */
export function withAsk(counts: TreeCounts, ask: boolean): TreeCounts {
  return ask ? { ...counts, needs_input: (counts.needs_input ?? 0) + 1 } : counts;
}

/** Paseo's mark for each state, as `ComposerPill`'s `segments` names them. */
export const PILL_MARK: Record<TreeState, "needs_input" | "failed" | "running" | "waiting" | "done"> = { needs_input: "needs_input", failed: "failed", working: "running", waiting: "waiting", done: "done" };

export type PillSegment = { state: LiveState | null; text: string };

/** One state's words, Paseo's: "1 needs input", "2 need input", "3 failed", "4 working", "5 waiting". */
export function stateWords(s: LiveState, n: number, t: Tr = english): string {
  const k = s === "needs_input" ? "needsInput" : s;
  return t(`app.agentTree.count.${k}`, { count: n });
}

/** The pill: one segment per live state, in Paseo's order; "9 subagents" once nothing is happening; none when empty. */
export function pillSegments(counts: TreeCounts, t: Tr = english): PillSegment[] {
  const live = LIVE_STATES.filter(s => (counts[s] ?? 0) > 0);
  if (live.length) return live.map(s => ({ state: s, text: stateWords(s, counts[s]!, t) }));
  return counts.all > 0 ? [{ state: null, text: t("app.agentTree.count.all", { count: counts.all }) }] : [];
}

/**
 * The most a pill label holds before Paseo cuts it (a plugin pill's label is capped at about 160 px, ~14 characters).
 * Without upstream's `segments`, the label is the one most urgent state.
 */
export const PILL_LABEL_MAX = 14;

/** The pill's label within the cap: its most urgent state ("2 need input", "4 working"), else "9 subagents". */
export function pillLabel(counts: TreeCounts, t: Tr = english): string {
  const lead = pillSegments(counts, t)[0]?.text ?? "";
  if (lead.length <= PILL_LABEL_MAX) return lead;
  // A translation too long for the cap keeps its number and mark: the tooltip and the popover say the rest.
  const n = LIVE_STATES.find(s => (counts[s] ?? 0) > 0);
  return String(n ? counts[n] : counts.all);
}

/** The most urgent state, for the pill's mark. */
export function leadState(counts: TreeCounts): TreeState {
  return LIVE_STATES.find(s => (counts[s] ?? 0) > 0) ?? "done";
}

/** The accessible name and the phone sheet's title, one line at 390: "Decision · Agents: 1 needs input, 4 working". */
export function pillTitle(counts: TreeCounts, ask: string | null, t: Tr = english): string {
  const segs = pillSegments(counts, t).map(s => s.text).join(", ");
  const agents = t("app.agentTree.title", { counts: segs });
  return ask ? `${ask} · ${agents}` : agents;
}

/** How deep the tree goes under the chat (1: direct children only). */
export function depthOf(agents: readonly Pick<TreeAgent, "agentId" | "parentAgentId">[], rootId: string): number {
  const parent = new Map(agents.map(a => [a.agentId, a.parentAgentId]));
  let max = 0;
  for (const a of agents) { let d = 0; let at: string | undefined = a.agentId; while (at && at !== rootId && d < 50) { d++; at = parent.get(at); } max = Math.max(max, d); }
  return max;
}

export type TreeRow =
  | { kind: "agent"; key: string; agent: TreeAgent; state: TreeState; depth: number; folded: number | null; summary: string | null }
  | { kind: "more-done"; key: string; depth: number; count: number; parentId: string };

/**
 * The tree's heading: "Agents · 1 needs input · 4 working", or just "Agents" where the phone sheet's title right above
 * already says the counts (the pill's own title, `pillTitle`), so they show once (invariant 176, a row says it once).
 */
export function treeHeading(counts: TreeCounts, t: Tr = english, sheetTitled = false): string {
  if (sheetTitled) return t("app.agentTree.headingPlain");
  return t("app.agentTree.heading", { counts: pillSegments(counts, t).map(s => s.text).join(" · ") || t("app.agentTree.count.all", { count: 0 }) });
}

export const FOLD_DONE_AFTER = 3;
export const MAX_INDENT = 4;
/**
 * Rows the tree shows above the ask's moves before "Show more", so Read and every Later choice stay on screen: Paseo's
 * desktop popover is a fixed 440 px tall at every width, a phone sheet is taller.
 */
export const ROWS_ABOVE_MOVES = { desktop: 3, phone: 4 } as const;

/**
 * The first `limit` rows (urgent branches sort first), how many agents the rest hold, and the live ones among them
 * (`held`), so "Show N more" names a working agent it holds back. `limit` null shows all.
 */
export function capRows(rows: readonly TreeRow[], limit: number | null): { shown: TreeRow[]; hidden: number; held: TreeAgent[] } {
  if (limit == null || rows.length <= limit + 1) return { shown: [...rows], hidden: 0, held: [] };
  const rest = rows.slice(limit);
  return {
    shown: rows.slice(0, limit),
    hidden: rest.reduce((n, r) => n + (r.kind === "more-done" ? r.count : 1 + (r.folded ?? 0)), 0),
    held: rest.flatMap(r => r.kind === "agent" && r.state !== "done" ? [r.agent] : []),
  };
}

/**
 * The rows the popover draws. Siblings sort by state then latest activity, children under their parent; a branch
 * where everything is done folds into its root (unless `open` names it); done leaves past FOLD_DONE_AFTER at one level
 * fold into one row (unless `open` names `more:<parent>`).
 */
export function treeRows(agents: readonly TreeAgent[], rootId: string, open: ReadonlySet<string> = new Set(), t: Tr = english): TreeRow[] {
  const kids = new Map<string, TreeAgent[]>();
  for (const a of agents) kids.set(a.parentAgentId, [...(kids.get(a.parentAgentId) ?? []), a]);
  const seen = new Set<string>([rootId]);
  const below = (id: string, guard = new Set<string>()): TreeAgent[] => (kids.get(id) ?? []).filter(k => !guard.has(k.agentId) && guard.add(k.agentId)).flatMap(k => [k, ...below(k.agentId, guard)]);
  // A sibling ranks by the most urgent state in its branch, so a coordinator holding a blocked child leads.
  const own = (a: TreeAgent) => STATE_ORDER.indexOf(stateOf(a));
  const ranks = new Map<string, number>();
  const rank = (a: TreeAgent) => { let r = ranks.get(a.agentId); if (r === undefined) { r = Math.min(own(a), ...below(a.agentId, new Set([a.agentId])).map(own)); ranks.set(a.agentId, r); } return r; };
  const at = (a: TreeAgent) => a.lastActivityAt ? Date.parse(a.lastActivityAt) || 0 : 0;
  const out: TreeRow[] = [];
  const walk = (id: string, depth: number) => {
    const list = [...(kids.get(id) ?? [])].filter(a => !seen.has(a.agentId)).sort((x, y) => rank(x) - rank(y) || at(y) - at(x));
    let doneLeaves = 0;
    const hidden: TreeAgent[] = [];
    for (const a of list) {
      if (seen.has(a.agentId)) continue;
      seen.add(a.agentId);
      const sub = below(a.agentId, new Set([a.agentId]));
      const state = stateOf(a);
      const allDone = state === "done" && sub.every(s => stateOf(s) === "done");
      if (state === "done" && !sub.length && !open.has(`more:${id}`) && ++doneLeaves > FOLD_DONE_AFTER) { hidden.push(a); continue; }
      const fold = allDone && sub.length > 0 && !open.has(a.agentId);
      const summary = sub.length ? pillSegments(countStates(sub), t).map(s => s.text).join(" · ") : null;
      out.push({ kind: "agent", key: a.agentId, agent: a, state, depth, folded: fold ? sub.length : null, summary });
      if (fold) for (const s of sub) seen.add(s.agentId);
      else walk(a.agentId, depth + 1);
    }
    if (hidden.length) out.push({ kind: "more-done", key: `more:${id}`, depth, count: hidden.length, parentId: id });
  };
  walk(rootId, 1);
  return out;
}

const LEAD_IN = /^(?:(?:ok(?:ay)?|now|next|so|alright|great|good)[,.!]?\s+)*(?:let me|i'll|i will|i'm going to|going to|now i'll|i'm)\s+/i;
/** Lines are at most this long, cut on a word. */
export const LINE_MAX = 80;

/** The first sentence of a reply, without a lead-in ("Let me…", "I'll…"), cut at `max` on a word. */
export function firstSentence(text: string | null | undefined, max = LINE_MAX): string | null {
  if (!text) return null;
  const plain = text.replace(/```[\s\S]*?```/g, " ").replace(/^\s*#{1,6}\s+/gm, "").replace(/^\s*[-*]\s+/gm, "").replace(/[*`>]/g, "").replace(/(^|\s)_+|_+(?=\s|$)/g, "$1").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\s+/g, " ").trim();
  if (!plain) return null;
  let s = (plain.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? plain).replace(LEAD_IN, "");
  if (!s) return null;
  s = s.charAt(0).toUpperCase() + s.slice(1);
  if (s.length <= max) return s.replace(/[.]$/, "");
  const cut = s.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max / 2))}…`;
}

/** "now", "6m", "2h", "3d": how long ago it last moved. */
export function age(iso: string | null | undefined, now: number): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const m = Math.max(0, Math.round((now - t) / 60_000));
  return m < 1 ? "now" : m < 60 ? `${m}m` : m < 60 * 24 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
}

/** The pill shows when replacement is on and the chat has subagents, or (off) when something needs the developer. */
export function pillShown(input: { replaced: boolean; counts: TreeCounts; ask: boolean }): boolean {
  if (input.replaced) return input.counts.all > 0 || input.ask;
  return input.ask || (input.counts.needs_input ?? 0) > 0;
}

/** A `follow.agent-tree` node as the tree draws it (the client and the `agent_tree` tool). */
export function treeAgentOf(n: { agentId: string; parentAgentId: string; title: string | null; status: string; workspaceId: string | null; lastActivityAt: string | null; permission?: boolean; backgroundWork?: number; line?: string | null }, rootWorkspaceId: string | null, workspaceTitle: (id: string) => string | null = () => null): TreeAgent {
  const elsewhere = n.workspaceId && rootWorkspaceId && n.workspaceId !== rootWorkspaceId ? workspaceTitle(n.workspaceId) ?? n.workspaceId : null;
  return { agentId: n.agentId, parentAgentId: n.parentAgentId, title: n.title, status: n.status, workspaceId: n.workspaceId, lastActivityAt: n.lastActivityAt,
    backgroundWork: n.backgroundWork ?? 0, asking: n.permission ? true : null, elsewhere, line: n.line ?? null };
}

/** `agent_tree`'s answer: the pill's counts in its words and every agent with its state, age and line, depth first. */
export function treeForAgent(out: { nodes: readonly (Parameters<typeof treeAgentOf>[0] & { depth: number })[]; more: number }, now: number) {
  const root = out.nodes.find(n => n.depth === 1)?.parentAgentId ?? null;
  const rootWorkspace = out.nodes.find(n => n.depth === 1)?.workspaceId ?? null;
  const agents = out.nodes.map(n => ({ n, a: treeAgentOf(n, rootWorkspace) }));
  const counts = countStates(agents.map(x => x.a));
  return {
    ...(root ? { root } : {}),
    counts: pillSegments(counts).map(s => s.text).join(", ") || "none",
    total: counts.all, depth: agents.reduce((m, x) => Math.max(m, x.n.depth), 0),
    ...(out.more ? { more: out.more } : {}),
    agents: agents.map(({ n, a }) => ({ id: n.agentId, parent: n.parentAgentId, depth: n.depth, title: n.title, state: stateOf(a),
      ...(n.workspaceId && n.workspaceId !== rootWorkspace ? { workspaceId: n.workspaceId } : {}), age: age(n.lastActivityAt, now) || null,
      ...(a.backgroundWork ? { background: a.backgroundWork } : {}), line: n.line ?? null })),
  };
}

/** The one-time offer to stand in for Paseo's subagents pill: on a Paseo that takes it, until picked or dismissed. */
export function agentsPillOfferShown(o: { offered: boolean; picked: boolean; dismissed: boolean }): boolean {
  return o.offered && !o.picked && !o.dismissed;
}
