import { readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { blockedTools, isAcp, openCapabilities, toolsOffWhy, type OpenCapabilities, type ToolsOffWhy } from "../shared/provider-support";
import { toolsOffKey, type ToolsOffRow } from "../shared/tools-off";

/**
 * What the last session on each provider said it takes (Paseo 0.21+ `agent.open.before` capabilities,
 * paseo-says-what-a-session-takes), for Settings → Agents and the agent_settings tool: whether the provider applies a
 * plugin's system prompt (else Follow-up's instructions come from a tool), and which of Follow-up's tools Paseo's tool
 * policy blocks there. Kept in `provider-capabilities.json` so a worker restart still knows; a provider no session has
 * opened on since (or any provider on an older host) falls back to Paseo's config and ACP_PROVIDERS.
 */
/** `toolsWhy`: why its sessions got no plugin tools (toolsOffWhy), when `blockedTools` is "all"; `agentId`, the session that said so. */
export type SeenCapabilities = { appendSystemPrompt: boolean; blockedTools: string[] | "all"; toolsWhy?: ToolsOffWhy; agentId?: string; at: number };

const str = (v: unknown) => typeof v === "string" && v ? v : undefined;

export class SessionCapabilities {
  private seen: Record<string, SeenCapabilities> = {};
  constructor(private file: string | null, private now: () => number = Date.now) {
    if (!file) return;
    try {
      const raw = JSON.parse(readFileSync(file, "utf8")) as { providers?: Record<string, SeenCapabilities> };
      for (const [id, v] of Object.entries(raw.providers ?? {})) {
        if (v && typeof v.appendSystemPrompt === "boolean" && (v.blockedTools === "all" || Array.isArray(v.blockedTools))) this.seen[id] = v;
      }
    } catch { /* none yet */ }
  }

  /**
   * One session opened: what Paseo said, against the tools Follow-up attached to it (`ours`). A session Follow-up gave
   * no tools says nothing about blocked tools, so the provider's earlier answer for those stays. `config`: Paseo's
   * config as the session opened (null when unread), for why it got no tools (tools-blocked-says-why). `stdio`: it
   * attached its stdio bridge instead of tools (blockedTools). A session Follow-up offered tools to is the provider's
   * newest: it keeps that session and time even when nothing else changed. `openedAt`: when the session opened, for a
   * record made later than that.
   */
  record(provider: string, request: { capabilities?: unknown }, ours: readonly string[], config: unknown = null, stdio = false, openedAt?: number): void {
    const caps = openCapabilities(request);
    if (!caps) return;
    const before = this.seen[provider];
    // Recorded late (a session without tools waits to be confirmed the developer's, server/tools-off-open.ts): a
    // session that opened after it already said what the provider gives now.
    if (openedAt !== undefined && before && before.at > openedAt) return;
    const observed = ours.length > 0 || stdio;
    const blocked = observed ? blockedTools(caps, ours, stdio) : before?.blockedTools ?? [];
    const toolsWhy = blocked !== "all" ? undefined : observed ? toolsOffWhy(provider, caps, config) : before?.toolsWhy;
    const agentId = !toolsWhy ? undefined : observed ? str((request as { agentId?: unknown }).agentId) : before?.agentId;
    const next: SeenCapabilities = { appendSystemPrompt: caps.appendSystemPrompt, blockedTools: blocked, ...(toolsWhy ? { toolsWhy } : {}), ...(agentId ? { agentId } : {}), at: this.now() };
    const same = before && before.appendSystemPrompt === next.appendSystemPrompt && JSON.stringify(before.blockedTools) === JSON.stringify(next.blockedTools) && JSON.stringify(before.toolsWhy) === JSON.stringify(next.toolsWhy);
    if (same && (!observed || before.agentId === next.agentId)) return;
    this.seen = { ...this.seen, [provider]: next };
    // One write at a time, each the latest value: overlapping writes to one file could land out of order.
    const file = this.file;
    if (file) this.writing = this.writing.then(() => writeFile(file, JSON.stringify({ providers: this.seen }), { mode: 0o600 })).catch(() => undefined);
  }
  private writing: Promise<void> = Promise.resolve();
  /** Waits for the last write (tests, before removing the directory). */
  flush(): Promise<void> { return this.writing; }

  get(provider: string): SeenCapabilities | null { return this.seen[provider] ?? null; }

  /**
   * Every provider whose last session got none of Follow-up's tools, newest first, with why (agent_settings `toolsOff`,
   * Home's notice: tools-off-shows-where-you-look). A later session with the tools takes its provider off.
   */
  toolsOff(label: (provider: string) => string): ToolsOffRow[] {
    return Object.entries(this.seen).flatMap(([provider, s]) => s.blockedTools === "all" && s.toolsWhy
      ? [{ provider, label: label(provider), why: s.toolsWhy, key: toolsOffKey(provider, s.toolsWhy), agentId: s.agentId ?? null, at: s.at }] : []).sort((a, b) => b.at - a.at);
  }

  /**
   * A catalog row's `acp` (instructions through a tool) and `blockedTools`: what its last session said, else the config
   * lookup (isAcp) and nothing blocked.
   */
  row(provider: string, config: Parameters<typeof isAcp>[1]): { acp: boolean; blockedTools?: string[] | "all"; toolsWhy?: ToolsOffWhy } {
    const s = this.get(provider);
    if (!s) return { acp: isAcp(provider, config) };
    const blocked = s.blockedTools === "all" || s.blockedTools.length ? s.blockedTools : undefined;
    return { acp: !s.appendSystemPrompt, ...(blocked ? { blockedTools: blocked } : {}), ...(blocked === "all" && s.toolsWhy ? { toolsWhy: s.toolsWhy } : {}) };
  }
}

/**
 * A session-open result without `capabilities`. Paseo 0.21's are read-only: a result carrying them changed fails the
 * hook, so none leaves with them at all (left out, they stay as they were; an older host never sends them).
 */
export function withoutCapabilities<R extends { capabilities?: unknown }>(result: R): R {
  if (!("capabilities" in result)) return result;
  const { capabilities: _kept, ...rest } = result;
  return rest as R;
}

export type { OpenCapabilities };
