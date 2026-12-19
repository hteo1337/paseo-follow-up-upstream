import { TASK_LINKS_MAX, type Obligation, type State, type Workspace } from "./model";
import { finishedTask } from "./finished";
import { TASK_ID_PREFIX_MIN } from "./task-dup";
import { idWords } from "./turn-checks.mjs";

/**
 * a-hand-off-carries-its-task (docs/coordination.md, Hand-offs link themselves): a new agent whose first prompt names
 * an open task by id (the full id or its first 8 characters, the forms agents already type) is linked to that task.
 * The link is a fact on the task (`Obligation.linked`) and a key on the agent (`TASK_LINK_KEY` in Paseo's agent
 * metadata). A linked agent that is not a root agent may call register_pr and update_obligation for that task only;
 * workspace_status lists every task's linked agents. The Hand-offs link their task switch
 * (`enable_task_links`, shared/features.mjs) turns all of it off.
 *
 * Everything here is pure: the worker reads the first prompt and calls these.
 */
export const TASK_LINK_KEY = "follow-up.task";
export { TASK_LINKS_MAX } from "./model";
const open = (o: Obligation) => !finishedTask(o);
const live = (w: Workspace) => w.enable_tracking && !w.archived;

/** Whether an id-shaped word names this task: its full id, or its first TASK_ID_PREFIX_MIN characters. */
const names = (word: string, id: string) => { const key = id.toLowerCase(); return word === key || (word.length === TASK_ID_PREFIX_MIN && key.startsWith(word)); };

export type TaskRef = { workspaceId: string; taskId: string };
/** Who started the new agent and where: its parent (Paseo's parentAgentId), and the workspaces to look in. */
export type BriefScope = { parentAgentId: string | null; workspaceIds: readonly (string | null | undefined)[] };

/**
 * The open task a first prompt names, or null. Looked up, in order: the open tasks of the given workspaces (the new
 * agent's and its parent's) and the open tasks its parent owns anywhere (`workingAgentId`: a coordinator in another
 * workspace). Without a parent (a hand-off made independent on purpose: another workspace's main agent, `paseo run`
 * with no caller) every tracked workspace's open tasks, where a word must name exactly one task. The first id the
 * prompt names wins; a word that names two tasks names neither.
 */
export function briefTask(text: string, workspaces: readonly Workspace[], scope: BriefScope): TaskRef | null {
  const words = idWords(text);
  if (!words.length) return null;
  const tracked = workspaces.filter(live);
  const near = new Set(scope.workspaceIds.filter((id): id is string => !!id));
  const candidates: TaskRef[] = [];
  for (const w of tracked) for (const o of w.obligations) if (open(o) && (near.has(w.id) || (!!scope.parentAgentId && o.workingAgentId === scope.parentAgentId))) candidates.push({ workspaceId: w.id, taskId: o.id });
  const pick = (pool: TaskRef[]) => {
    for (const word of words) {
      const hits = pool.filter(c => names(word, c.taskId));
      if (hits.length === 1) return hits[0];
    }
    return null;
  };
  const found = pick(candidates);
  if (found || scope.parentAgentId) return found;
  const everywhere: TaskRef[] = [];
  for (const w of tracked) for (const o of w.obligations) if (open(o)) everywhere.push({ workspaceId: w.id, taskId: o.id });
  return pick(everywhere);
}

/** Records the link on the task (idempotent: an agent is linked once). Returns false when nothing changed. */
export function linkTask(w: Workspace, taskId: string, agent: { id: string; title: string | null }, at: string): boolean {
  const o = w.obligations.find(o => o.id === taskId);
  if (!o || !open(o) || o.linked?.some(l => l.agentId === agent.id)) return false;
  o.linked = [...(o.linked ?? []), { agentId: agent.id, title: agent.title ? agent.title.slice(0, 200) : null, at }].slice(-TASK_LINKS_MAX);
  return true;
}

/** The task an agent is linked to (its newest link, open or not), or null. */
export function linkOf(state: Pick<State, "workspaces">, agentId: string): (TaskRef & { at: string }) | null {
  let best: (TaskRef & { at: string }) | null = null;
  for (const w of state.workspaces) for (const o of w.obligations) {
    const l = o.linked?.find(l => l.agentId === agentId);
    if (l && (!best || l.at > best.at)) best = { workspaceId: w.id, taskId: o.id, at: l.at };
  }
  return best;
}

/**
 * Open task ids (8 characters) per tracked workspace, for scopes.json: the hook says its one line when a create_agent
 * brief names none of the caller's. Only workspaces with open tasks are listed.
 */
export function openTaskIds(workspaces: readonly Workspace[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const w of workspaces) {
    if (!live(w)) continue;
    const ids = w.obligations.filter(open).map(o => o.id.slice(0, TASK_ID_PREFIX_MIN));
    if (ids.length) out[w.id] = ids;
  }
  return out;
}

/**
 * What a linked agent's update_obligation may do: update its own task by id. A write with no id or another task's id
 * is refused with the one call that works (errors-teach-with-an-example). The task's recorded owner stays unless the
 * call names one: the coordinator keeps it, and the link already says who builds.
 */
export function linkedUpdate<T extends { id?: string; workingAgentId?: string }>(input: T, task: Obligation, matches: (id: string) => boolean): T & { id: string; workingAgentId?: string } {
  if (!input.id || !matches(input.id)) throw new Error(`You can update only the task your brief named: ${task.id.slice(0, TASK_ID_PREFIX_MIN)} "${task.title.slice(0, 80)}". Call update_obligation {id: "${task.id.slice(0, TASK_ID_PREFIX_MIN)}", status: "working", evidence: "<what changed>"}; anything else goes to the agent that started you.`);
  return { ...input, id: task.id, workingAgentId: input.workingAgentId ?? task.workingAgentId };
}

/** The agent's link when it can act on it: the task is open and its workspace tracked. */
export function openLink(state: Pick<State, "workspaces">, agentId: string): TaskRef | null {
  const link = linkOf(state, agentId);
  if (!link) return null;
  const w = state.workspaces.find(w => w.id === link.workspaceId);
  const o = w?.obligations.find(o => o.id === link.taskId);
  return w && live(w) && o && open(o) ? { workspaceId: link.workspaceId, taskId: link.taskId } : null;
}

/**
 * Whether a non-root agent opening now could be or is linked, so its session gets the linked role's tools: it already
 * is, or its workspace has open tasks, or its parent owns one. Paseo opens a new agent's session before its first
 * prompt, so the tools come with the chance of a link; each call re-checks the link itself (`openLink`).
 */
export function linkPossible(state: Pick<State, "workspaces">, agentId: string, workspaceId: string | null, parentAgentId: string | null): boolean {
  if (openLink(state, agentId)) return true;
  return state.workspaces.some(w => live(w) && w.obligations.some(o => open(o) && (w.id === workspaceId || (!!parentAgentId && o.workingAgentId === parentAgentId))));
}

/** The first prompt of a timeline page: the text of its first user message, or null. */
export function firstPrompt(items: readonly unknown[]): string | null {
  for (const item of items) {
    const i = item as { type?: unknown; text?: unknown } | null;
    if (i && i.type === "user_message" && typeof i.text === "string") return i.text;
  }
  return null;
}
