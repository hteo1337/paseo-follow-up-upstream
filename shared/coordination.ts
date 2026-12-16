import { finishedTask } from "./finished";
import type { Obligation, Workspace } from "./model";
import { BAND_NOTES, handoffLine, ownerLine } from "./agent-text.mjs";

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
