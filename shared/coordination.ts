import { fullRefOf } from "./forge";
import { finishedTask } from "./finished";
import type { Obligation, Workspace } from "./model";
import { BAND_NOTES, handoffLine, ownerLine, rollupLine, routedVerdictLine } from "./agent-text.mjs";

/**
 * Coordination (docs/coordination.md): sizing advice for a main agent's open tasks, and quiet hand-offs. Pure; the
 * worker, scopes.json and the agent hook read it. The sizes are data here, never a screen (no new terms in the UI).
 */
export const COORDINATION = {
  /** Open tasks from which a band starts. Solo (1-2) says nothing: doing the work yourself is the default. */
  bands: { team: 3, coordinators: 6 },
  /** How long a handed-off task may sit unchanged with its owner not running before the main agent hears of it. */
  handoffQuietMinutes: 30,
} as const;

export type Band = "solo" | "team" | "coordinators";
const RANK: Record<Band, number> = { solo: 0, team: 1, coordinators: 2 };

/** The open (unfinished) tasks of a workspace. */
export const openTasks = (w: Pick<Workspace, "obligations">): Obligation[] => w.obligations.filter(o => !finishedTask(o));

export function bandOf(open: number): Band {
  return open >= COORDINATION.bands.coordinators ? "coordinators" : open >= COORDINATION.bands.team ? "team" : "solo";
}

/**
 * The note for a write that moved the open-task count from `before` to `after`: only a move up into Team or
 * Coordinators says anything, once (coordination-tips-say-it-once). A move down, or within a band, says nothing.
 */
export function bandNote(before: number, after: number): string | null {
  const from = bandOf(before), to = bandOf(after);
  if (RANK[to] <= RANK[from] || to === "solo") return null;
  return BAND_NOTES[to];
}

/** A title of at most 60 characters, cut at a word (the due line's rule). */
export const shortTitle = (title: string) => title.length <= 60 ? title : `${title.slice(0, 59).replace(/\s+\S*$/, "")}…`;

/** A task handed to another agent: open, not blocked on the developer, its recorded agent isn't the main agent. */
export function handedOff(w: Pick<Workspace, "mainAgentId">, o: Obligation): o is Obligation & { workingAgentId: string } {
  return !finishedTask(o) && o.status !== "blocked" && !!o.workingAgentId && o.workingAgentId !== w.mainAgentId;
}

export type OwnedTask = { workspaceId: string; id: string; updatedAt: string | null; line: string };
/**
 * Every handed-off task by its owner, for scopes.json's `owners` (any agent, in any workspace): the hook says
 * `ownerLine` to an owner that ends a turn which did work without updating the task or messaging another agent.
 */
export function ownedByAgent(workspaces: readonly Workspace[]): Record<string, OwnedTask[]> {
  const out: Record<string, OwnedTask[]> = {};
  for (const w of workspaces) {
    if (!w.enable_tracking || w.archived) continue;
    for (const o of w.obligations) {
      if (!handedOff(w, o)) continue;
      (out[o.workingAgentId] ??= []).push({ workspaceId: w.id, id: o.id, updatedAt: o.updatedAt ?? null, line: ownerLine(o.id.slice(0, 8), shortTitle(o.title)) });
    }
  }
  return out;
}

/**
 * The main agent's quiet hand-off entries, in the due list's shape (shared/task-due.ts DueEntry), so the Stop hook's
 * pickNudges caps them like any due task (at most 3 a turn, each twice, once a day): a handed-off task whose owner
 * isn't running (idle, closed, archived) and which nobody updated for `handoffQuietMinutes`. A task without
 * `updatedAt` (written before 2.9) or whose owner's state isn't known says nothing: no guess.
 */
export function quietHandoffs(w: Workspace): Array<{ id: string; key: string; revision: number; dueAt: string; line: string }> {
  const minutes = COORDINATION.handoffQuietMinutes;
  const out = [];
  for (const o of w.obligations) {
    if (!handedOff(w, o) || !o.updatedAt) continue;
    const live = w.taskAgents?.[o.workingAgentId];
    if (!live || live.state === "working") continue;
    const dueAt = new Date(Date.parse(o.updatedAt) + minutes * 60_000).toISOString();
    out.push({ id: o.id, key: `handoff:${o.workingAgentId}:${o.updatedAt}`, revision: o.revision, dueAt, line: handoffLine(o.id.slice(0, 8), shortTitle(o.title), live.title ?? "its agent", live.state, minutes) });
  }
  return out;
}

/**
 * The main agent's load (docs/coordination.md, section 3; invariant `the-main-agents-load-is-counted`): its turns started
 * in the last hour by what started them, from the inbox's own classification of each turn start (no read of its own).
 * The developer: their message (or a decision they clicked). Agents: another agent's message or a child's report.
 * Follow-up: its batch, recovery, hook continuation, an Assistant forward or a scheduled start. Other: anything else
 * (Paseo's system prompts, a session continuation, a deferred message, a start nobody can name).
 */
/** Turns per agent kept for the window; a busier hour counts the newest (the inbox row's bound too). */
export const LOAD_TURNS_MAX = 200;
export const LOAD = {
  windowMs: 3_600_000,
  cap: LOAD_TURNS_MAX,
  /** Agent-started turns an hour from which the advice and the developer's phrase speak (agents.json can change it). */
  agentMessagesPerHour: 12,
} as const;
export const LOAD_SOURCES = ["developer", "agents", "followUp", "other"] as const;
export type LoadSource = typeof LOAD_SOURCES[number];
export type LoadCounts = Record<LoadSource, number> & { total: number };

/** The inbox classifier's sender (server/inbox-classifier.ts) as a load source. */
export function loadSource(sender: string): LoadSource {
  return sender === "tom" ? "developer" : sender === "agent" ? "agents" : sender === "follow-up" || sender === "schedule" ? "followUp" : "other";
}
/** Counts of turn starts (`[at, source]`) within the window ending `now`. */
export function loadCounts(turns: readonly (readonly [number, LoadSource])[], now: number): LoadCounts {
  const out: LoadCounts = { developer: 0, agents: 0, followUp: 0, other: 0, total: 0 };
  for (const [at, source] of turns) if (now - at < LOAD.windowMs && at <= now) { out[source]++; out.total++; }
  return out;
}
/** The developer's phrase on the main agent's line, only at or above the threshold: "20 messages in the last hour · 14 from agents". */
export function loadPhrase(counts: Pick<LoadCounts, "agents" | "total"> | null, threshold: number): string | null {
  if (!counts || counts.agents < threshold) return null;
  return `${counts.total} messages in the last hour · ${counts.agents} from agents`;
}
/** Hand-offs waiting: open tasks of the workspace whose owner isn't the main agent. */
export const handoffsWaiting = (w: Workspace): number => w.obligations.filter(o => handedOff(w, o)).length;

/**
 * Why the engine's read found a workspace's main agent unavailable (server/daemon.ts observe): archived, gone, or moved.
 * A coordinator in that state can't take its PRs' repairs, so they stay with the main agent.
 */
export const MAIN_UNAVAILABLE = "Main agent is unavailable or moved to another workspace";

/** Where a routed PR's checks and repairs go: the coordinator that owns it, in its own workspace (Workspace.prRoutes). */
export type PrRoute = { agentId: string; workspaceId: string; title: string | null };

const activeWorkspace = (w: Workspace) => w.enable_tracking && !w.archived && !w.dormant;
/** A main agent that can take messages: its workspace is followed and awake, and the last read found it neither gone nor moved. */
const mainLive = (w: Workspace) => activeWorkspace(w) && w.goneAgent?.agentId !== w.mainAgentId && w.runtimeReason !== MAIN_UNAVAILABLE;
const handsTo = (w: Workspace, agentId: string) => w.obligations.some(o => handedOff(w, o) && o.workingAgentId === agentId);

/**
 * Each workspace's coordinators (pr-events-go-to-the-pr-owner): the live main agents of other active workspaces that
 * own one of its open handed-off tasks (`workingAgentId`), where the hand-off runs one way (two workspaces that hand
 * tasks to each other have no coordinator between them).
 */
export function coordinatorsOf(workspaces: readonly Workspace[]): Map<string, Workspace[]> {
  const out = new Map<string, Workspace[]>();
  // One pass over the tasks, no allocation when nothing is handed off (the common case: every engine pass runs this).
  let mains: Map<string, Workspace> | null = null;
  for (const w of workspaces) {
    if (!activeWorkspace(w)) continue;
    for (const o of w.obligations) {
      if (!handedOff(w, o)) continue;
      mains ??= new Map(workspaces.filter(mainLive).map(c => [c.mainAgentId, c]));
      const c = mains.get(o.workingAgentId);
      if (!c || c.id === w.id || handsTo(c, w.mainAgentId)) continue;
      const found = out.get(w.id) ?? [];
      if (!found.includes(c)) { found.push(c); out.set(w.id, found); }
    }
  }
  return out;
}

const samePr = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const openPr = (p: Workspace["prs"][number]) => p.snapshot?.state !== "MERGED" && p.snapshot?.state !== "CLOSED" && p.recordedState !== "MERGED" && p.recordedState !== "CLOSED";

/**
 * pr-events-go-to-the-pr-owner: a workspace's open PRs that exactly one of its coordinators also registered, by PR key.
 * That coordinator's own workspace already repairs them, so this one sends none and wait_for_checks answers its owner.
 * A PR two coordinators registered is ambiguous and stays (prOwner's rule: never route by recency).
 */
export function prRoutes(workspaces: readonly Workspace[]): Map<string, Record<string, PrRoute>> {
  const out = new Map<string, Record<string, PrRoute>>();
  for (const [id, coordinators] of coordinatorsOf(workspaces)) {
    const w = workspaces.find(x => x.id === id)!;
    const routes: Record<string, PrRoute> = {};
    for (const p of w.prs) {
      if (!openPr(p)) continue;
      const owners = coordinators.filter(c => c.prs.some(q => samePr(q.key, p.key)));
      if (owners.length === 1) routes[p.key] = { agentId: owners[0].mainAgentId, workspaceId: owners[0].id, title: owners[0].mainAgentTitle ?? owners[0].title ?? null };
    }
    if (Object.keys(routes).length) out.set(id, routes);
  }
  return out;
}

/** `prs`: each green or failing PR's state by PR key (running ones aren't news). The Stop hook says the line when one differs
 * from what the agent last heard, by the roll-up or by its own watch (`hook-state/rollup-<agent>.json` `prs`). */
export type RollupState = "green" | "failing";
export type Rollup = { line: string; prs: Record<string, RollupState> };
/**
 * The main agent's one roll-up line (pr-events-go-to-the-pr-owner): its coordinators' open PRs, green, failing (with
 * whom) and running, said at its turn end when the green or failing set changed. Null when none is green or failing.
 */
export function rollupOf(coordinators: readonly Workspace[]): Rollup | null {
  const seen = new Set<string>();
  const green: string[] = [], failing: { ref: string; who: string }[] = [];
  const prs: Record<string, RollupState> = {};
  let running = 0;
  for (const c of coordinators) for (const p of c.prs) {
    const s = p.snapshot;
    if (!openPr(p) || !s?.complete || seen.has(p.key.toLowerCase())) continue;
    seen.add(p.key.toLowerCase());
    const ref = fullRefOf(p.repo, p.number);
    if (s.conflict || s.failedChecks.length) { failing.push({ ref, who: c.mainAgentTitle ?? c.title }); prs[p.key] = "failing"; }
    else if (s.checksPending) running++;
    else { green.push(ref); prs[p.key] = "green"; }
  }
  if (!green.length && !failing.length) return null;
  const who = [...new Set(failing.map(f => f.who))].join(", ");
  return { line: rollupLine(green, failing.length, who, running), prs };
}

/** What a watch verdict tells the roll-up: passed is green, a failure or a conflict failing; anything else nothing. */
export const toldState = (kind: string): RollupState | null => kind === "passed" ? "green" : kind === "failed" || kind === "conflict" ? "failing" : null;
/** A routed PR's watch message to an agent other than its owner names who has it (pr-events-go-to-the-pr-owner). */
export function routedVerdictText(text: string, kind: string, route: PrRoute | undefined, agentId: string): string {
  if (!route || route.agentId === agentId) return text;
  return `${text} ${routedVerdictLine(route.title ?? "its coordinator", toldState(kind) === "failing")}`;
}
