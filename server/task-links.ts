import type { State } from "../shared/model";
import { briefTask, firstPrompt, type TaskRef } from "../shared/task-links";
import { cacheAge } from "../shared/cache-age";

/**
 * a-hand-off-carries-its-task, the worker's side (shared/task-links.ts has the rules). Paseo's agent.created carries no
 * prompt and the session opens before the first one, so a created agent is remembered here and its first turn's start
 * reads its timeline tail once (a few items, the agent is live then: invariant 1) for the first user message. A link
 * goes on the task (the store) and on the agent (Paseo metadata, `TASK_LINK_KEY`). Nothing else is read or kept: an
 * agent whose first turn doesn't start within PENDING_MS, or after a worker restart, isn't linked.
 */
export const PENDING_MS = 10 * 60_000;
export const PENDING_MAX = 500;
/** Timeline items read at a first turn's start: the first prompt is the newest user message. */
export const FIRST_TURN_ITEMS = 6;

type Created = { id: string; parentAgentId: string | null; workspaceId: string | null; title: string | null };
export type LinkerDeps = {
  enabled(): Promise<boolean>;
  state(): Promise<Pick<State, "workspaces">>;
  tail(agentId: string, limit: number): Promise<unknown[]>;
  /** The workspace Paseo lists an agent in (the parent's), from the directory the worker holds; null when unknown. */
  workspaceOf(agentId: string): string | null;
  /** Writes the link on the task; false when nothing changed (already linked, the task closed meanwhile). */
  link(ref: TaskRef, agent: { id: string; title: string | null }): Promise<boolean>;
  /** Writes the agent's metadata key; failures are the caller's to ignore (a host without entity metadata). */
  tag(agentId: string, ref: TaskRef): Promise<void>;
  now(): number;
};

export class TaskLinker {
  private pending = new Map<string, Created & { at: number }>();
  constructor(private d: LinkerDeps) {}
  /** agent.created: remember it until its first turn starts. */
  created(agent: Created): void {
    const now = this.d.now();
    for (const [id, p] of this.pending) if (cacheAge(now, p.at) > PENDING_MS || this.pending.size >= PENDING_MAX) this.pending.delete(id); else break;
    this.pending.set(agent.id, { id: agent.id, parentAgentId: agent.parentAgentId ?? null, workspaceId: agent.workspaceId ?? null, title: agent.title ?? null, at: now });
  }
  /** agent.turn_started: the first one links the task its prompt names. Returns the link, or null. */
  async firstTurn(agentId: string): Promise<TaskRef | null> {
    const p = this.pending.get(agentId);
    if (!p) return null;
    this.pending.delete(agentId);
    if (cacheAge(this.d.now(), p.at) > PENDING_MS || !await this.d.enabled()) return null;
    const text = firstPrompt(await this.d.tail(agentId, FIRST_TURN_ITEMS).catch(() => []));
    if (!text) return null;
    const parentWorkspace = p.parentAgentId ? this.d.workspaceOf(p.parentAgentId) : null;
    const ref = briefTask(text, (await this.d.state()).workspaces, { parentAgentId: p.parentAgentId, workspaceIds: [p.workspaceId, parentWorkspace] });
    if (!ref) return null;
    if (!await this.d.link(ref, { id: agentId, title: p.title })) return null;
    await this.d.tag(agentId, ref).catch(() => undefined);
    return ref;
  }
  /** For tests and the worker's status: how many agents wait for their first turn. */
  get waiting(): number { return this.pending.size; }
}
