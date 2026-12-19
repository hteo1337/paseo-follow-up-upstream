/**
 * Whether Paseo has this agent's runtime in memory right now.
 *
 * Reading an agent's timeline (fetch_agent_timeline) or its provider subagents goes through the daemon's
 * ensureAgentLoaded, which resumes an unloaded agent from persistence (provider CLI plus every MCP server,
 * about 650 MB) and keeps it loaded for an hour. Follow-up must never do that on its own.
 *
 * An unloaded agent's snapshot is projected from its stored record and reports the last persisted
 * status (usually "idle", rarely "closed"), so status alone can't tell. A loaded agent's snapshot always
 * carries `activeTurn` (null between turns); the stored projection never does. Running, initializing and
 * permission-waiting agents are live by definition. Anything else is treated as unloaded: when in doubt,
 * don't wake it.
 */
export type LoadSignals = { status: string; activeTurn?: unknown; pendingPermissions?: unknown[] | null; backgroundWork?: { count?: unknown } | null; waitingOn?: unknown };
export const LIVE_STATUSES = ["running", "initializing"];
/**
 * Paseo 0.16 reports an agent's live background work (shells, tasks it started and ended its turn on) as
 * `backgroundWork: { count }` in fetch_agent and the agent list. Absent on 0.15, so 0 there. Anything but a positive
 * number reads as 0: `backgroundWork.list()` throws before an agent's first turn, and unknown is not busy here.
 */
export type WorkSignals = { status: string; backgroundWork?: { count?: unknown } | null; waitingOn?: unknown };
/** Statuses with no live runtime: whatever background count the agent last reported is not work that will ever end. */
export const DEAD_STATUSES = ["error", "closed"];
export function backgroundCount(agent: WorkSignals | null | undefined): number {
  // An agent in error or closed has no runtime left to finish its jobs: a count it still carries can never clear, so it
  // never holds Done, a sent message's settle or anything else that waits for "all work finished" (2026-11-23).
  if (!agent || DEAD_STATUSES.includes(agent.status)) return 0;
  const n = agent.backgroundWork?.count;
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0;
}
/**
 * What an agent still waits on after its turn ended (invariant 416, waiting-is-working): its live background work, or
 * Paseo 0.21's `waitingOn` (that work plus the agents it awaits a finish from), whichever is larger. Paseo shows such an
 * agent Waiting; its lifecycle status stays "idle". Before 0.21 `waitingOn` is absent, so this is `backgroundCount`.
 */
export function waitingCount(agent: WorkSignals | null | undefined): number {
  if (!agent || DEAD_STATUSES.includes(agent.status)) return 0;
  const n = agent.waitingOn;
  return Math.max(backgroundCount(agent), typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0);
}
/** Paseo's workspace status for a workspace at work: running a turn, or (0.21) waiting on work its agents started. */
export const workspaceBusy = (status: string | null | undefined) => status === "running" || status === "waiting";
/** Running for Follow-up: mid-turn, starting, or waiting on work it started. Status invariants background-work-is-running and 416. */
export const isLive = (agent: WorkSignals | null | undefined) => !!agent && (LIVE_STATUSES.includes(agent.status) || waitingCount(agent) > 0);
/** The status Follow-up acts on: an idle agent still waiting on work it started reads "running" (no finished, no repairs). */
export const liveStatus = (agent: WorkSignals) => !LIVE_STATUSES.includes(agent.status) && waitingCount(agent) > 0 ? "running" : agent.status;
export function isLoaded(agent: LoadSignals | null | undefined): boolean {
  if (!agent) return false;
  // Only signals of a runtime in memory: waiting on another agent (`waitingOn`) alone says nothing about this one's.
  if (LIVE_STATUSES.includes(agent.status) || backgroundCount(agent) > 0 || !!agent.pendingPermissions?.length) return true;
  return agent.status !== "closed" && Object.prototype.hasOwnProperty.call(agent, "activeTurn") && agent.activeTurn !== undefined;
}

/**
 * A listed agent with the status the shared directory holds now (invariant 276, status-never-waits-on-a-cache-ttl):
 * a copy of Paseo's agent list may be seconds old, but its running or idle never is. The same object when nothing
 * moved, so a list allocates only for the rows whose status changed; with no live answer the listed status stands.
 */
export function withLiveStatus<T extends { status: string }>(row: T, live: string | null | undefined): T {
  return live && live !== row.status ? { ...row, status: live } : row;
}

/**
 * A handle's refresh() as a real promise that always resolves (tests/refresh-not-a-promise.test.ts). 2026-12-05: useTurn
 * chained .catch().then() straight onto refresh(), so a handle answering with anything but a Promise threw inside the
 * effect and the agent card's boundary dropped the card ("handle.refresh(...).catch(...).then is not a function").
 */
export const refreshQuietly = (handle: { refresh(): unknown }): Promise<void> =>
  Promise.resolve().then(() => handle.refresh()).then(() => undefined, () => undefined);
