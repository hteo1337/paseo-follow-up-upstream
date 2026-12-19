import { blockedTools, openCapabilities, toolsOffWhy } from "../shared/provider-support";
import { toolsOffKey, type ToolsOffCard } from "../shared/tools-off";

/**
 * A session Paseo opened without Follow-up's tools (tools-off-is-the-developers-agent): the provider's row (Settings,
 * Home's notice) and the agent's chat card wait until Paseo's snapshot shows the agent is one of the developer's.
 * Paseo 0.21.5 also opens its own helper agents (commit messages, PR text, branch names: `internal` in the snapshot)
 * as interactive sessions with tools off by design, with every setting on; they used to put "Agents on <provider> get
 * none of Follow-up's tools" on Home. A brand-new agent has no snapshot yet when its session opens, so it is read
 * again a few times; an agent Paseo never shows, or shows as internal, says nothing about the developer's agents.
 * A session that got its tools is recorded at once, as before.
 */
export const CONFIRM_DELAYS_MS = [0, 1_000, 3_000, 10_000, 30_000] as const;

export type AgentSnapshot = { internal?: unknown } | null | undefined;
/** Whether the agent is the developer's: true once a snapshot shows it and not as internal; false otherwise. */
export async function isDevelopersAgent(agentId: string, refresh: (id: string) => Promise<AgentSnapshot>, sleep: (ms: number) => Promise<void> = ms => new Promise(r => setTimeout(r, ms)).then(() => undefined), delays: readonly number[] = CONFIRM_DELAYS_MS): Promise<boolean> {
  for (const ms of delays) {
    if (ms) await sleep(ms);
    let snapshot: AgentSnapshot;
    try { snapshot = await refresh(agentId); } catch { snapshot = null; }
    if (snapshot) return snapshot.internal !== true;
  }
  return false;
}

type Request = { agentId?: unknown; capabilities?: unknown };
export type OpenDeps = {
  record(provider: string, request: Request, ours: readonly string[], config: unknown, stdio: boolean, openedAt: number): void;
  offer(agentId: string, card: ToolsOffCard): void;
  label(provider: string): string;
  refresh(id: string): Promise<AgentSnapshot>;
  now(): number;
  sleep?(ms: number): Promise<void>;
  delays?: readonly number[];
};
/** One interactive session opened: record what Paseo said, and when it got none of Follow-up's tools, the card. */
export async function noteOpen(provider: string, request: Request, ours: readonly string[], config: unknown, stdio: boolean, d: OpenDeps): Promise<void> {
  const openedAt = d.now();
  const caps = openCapabilities(request);
  if (!caps || blockedTools(caps, ours, stdio) !== "all") { d.record(provider, request, ours, config, stdio, openedAt); return; }
  const agentId = typeof request.agentId === "string" ? request.agentId : "";
  if (!agentId || !await isDevelopersAgent(agentId, d.refresh, d.sleep, d.delays)) return;
  d.record(provider, request, ours, config, stdio, openedAt);
  const why = toolsOffWhy(provider, caps, config);
  d.offer(agentId, { provider, label: d.label(provider), why, key: toolsOffKey(provider, why) });
}
