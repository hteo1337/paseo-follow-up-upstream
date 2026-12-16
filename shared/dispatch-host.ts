import type { Tr } from "./i18n";
import type { FleetRecord } from "./assistant-host";

/**
 * dispatch-starts-on-the-chosen-host (AGENTS.md invariant 505). With Follow-up on two hosts or more, Dispatch has a
 * Host row (first, above Project): the workspace, its agent, the dispatch's record, its toast and its Undo all live
 * on the host chosen there, because Dispatch runs in that host's own copy (its `follow.dispatch-*` RPCs). The agent
 * tools `dispatch` and `start_workspace` take the same choice as `host` (a label or an id). With one host nothing is
 * drawn and nothing changes. Pure, so every choice and line is testable without rendering.
 */

/** Why a host can or can't take work now. */
export type DispatchHostState = "ready" | "offline" | "none" | "older";
export type DispatchHostOption = { hostId: string; label: string; state: DispatchHostState };

/** A host's name as Paseo labels it; a blank label falls back to its id. */
const nameOf = (h: { serverId: string; label: string }) => h.label.trim() || h.serverId;

/**
 * Every host Paseo lists, in Paseo's order, with what Dispatch can do there: `ready` (its copy is on the page and the
 * host online), `offline`, `none` (no Follow-up copy on an online host) or `older` (a copy too old to be drawn into
 * the fleet). `copies` are the Follow-up copies on the page; `older` the hosts whose copy predates the fleet.
 */
export function dispatchHostOptions(hosts: readonly { serverId: string; label: string; status: string }[], copies: readonly { hostId: string; online: boolean }[], older: ReadonlySet<string> = new Set()): DispatchHostOption[] {
  return hosts.map(h => {
    const copy = copies.find(c => c.hostId === h.serverId);
    const online = h.status === "online" && (copy?.online ?? true);
    const state: DispatchHostState = !online ? "offline" : copy ? "ready" : older.has(h.serverId) ? "older" : "none";
    return { hostId: h.serverId, label: nameOf(h), state };
  });
}

/** The Host row shows only when two hosts or more have Follow-up on the page (one host: Dispatch as before). */
export const showHostRow = (copies: readonly unknown[]) => copies.length >= 2;

/** Why the default landed where it did (the row's reason). */
export type HostWhy = "asked" | "last" | "most" | "here";

/**
 * The host Dispatch starts on until the developer picks one, in order: the host the request asked for (a retry of a
 * dispatch, the workspace on screen); the host the developer dispatched to last (from the hosts' own records, so it
 * follows them to every device); the host with most of their tracked workspaces; this host. Only a `ready` host is
 * ever a default. Null when none is ready.
 */
export function defaultDispatchHost(options: readonly DispatchHostOption[], prefs: { asked?: string | null; last?: string | null; tracked?: Readonly<Record<string, number>>; here: string }): { hostId: string; why: HostWhy } | null {
  const ready = options.filter(o => o.state === "ready");
  if (!ready.length) return null;
  const has = (id: string | null | undefined) => !!id && ready.some(o => o.hostId === id);
  if (has(prefs.asked)) return { hostId: prefs.asked!, why: "asked" };
  if (has(prefs.last)) return { hostId: prefs.last!, why: "last" };
  const tracked = prefs.tracked ?? {};
  const counts = ready.map(o => tracked[o.hostId] ?? 0);
  const top = Math.max(...counts);
  // "Most" only when one host clearly holds more; a tie (or nothing tracked) stays here.
  if (top > 0 && counts.filter(n => n === top).length === 1) {
    const hostId = ready[counts.indexOf(top)]!.hostId;
    return { hostId, why: hostId === prefs.here ? "here" : "most" };
  }
  return has(prefs.here) ? { hostId: prefs.here, why: "here" } : { hostId: ready[0]!.hostId, why: "most" };
}

/** The host whose newest dispatch record is newest: where the developer dispatched last. Null with no records. */
export function lastDispatchHost(byHost: readonly { hostId: string; records: readonly { at: string }[] }[]): string | null {
  let best: { hostId: string; at: number } | null = null;
  for (const h of byHost) for (const r of h.records) {
    const at = Date.parse(r.at);
    if (Number.isFinite(at) && (!best || at > best.at)) best = { hostId: h.hostId, at };
  }
  return best?.hostId ?? null;
}

/** A muted host's reason, in the developer's words ("laptop is offline"); null for a host that can take work. */
export function hostReason(o: DispatchHostOption, t: Tr): string | null {
  switch (o.state) {
    case "offline": return t("dispatch.host.offline", { host: o.label });
    case "none": return t("dispatch.host.none", { host: o.label });
    case "older": return t("dispatch.host.older", { host: o.label });
    default: return null;
  }
}

/** A muted chip's short tag after the host's name ("offline"); null for a host that can take work. */
export function hostTag(o: DispatchHostOption, t: Tr): string | null {
  return o.state === "offline" ? t("dispatch.host.offlineTag") : o.state === "none" ? t("dispatch.host.noneTag") : o.state === "older" ? t("dispatch.host.olderTag") : null;
}

/** The line beside the Host chips: why this host. */
export function hostWhyLine(why: HostWhy | "picked", t: Tr): string {
  return why === "picked" ? t("dispatch.host.whyPicked") : why === "asked" ? t("dispatch.host.whyAsked") : why === "last" ? t("dispatch.host.whyLast") : why === "most" ? t("dispatch.host.whyMost") : t("dispatch.host.whyHere");
}

export type HostProject = { id: string; name: string; hostId: string };

/**
 * The Project choices with a Host row: the chosen host's projects, then the projects only another ready host has
 * (named with that host, "on laptop"), so picking one moves the Host chip with it. A repository on both hosts shows
 * once, as the chosen host's. Names compare without case.
 */
export function projectChoices(chosen: string, byHost: readonly { hostId: string; projects: readonly { id: string; name: string }[] }[]): HostProject[] {
  const own = byHost.find(h => h.hostId === chosen)?.projects ?? [];
  const seen = new Set(own.map(p => p.name.toLowerCase()));
  const out: HostProject[] = own.map(p => ({ ...p, hostId: chosen }));
  for (const h of byHost) {
    if (h.hostId === chosen) continue;
    for (const p of h.projects) { const k = p.name.toLowerCase(); if (seen.has(k)) continue; seen.add(k); out.push({ ...p, hostId: h.hostId }); }
  }
  return out;
}

/**
 * What the dialog keeps when the host changes. Project ids are per host, so the project carries over by name (or is
 * dropped when the new host lacks it); the base and the agent were the old host's and go; the title, branch,
 * workspace kind and note are the developer's words and stay.
 */
export function carryOverrides<O extends { projectId?: string; base?: string; agent?: unknown }>(o: O, from: readonly { id: string; name: string }[], to: readonly { id: string; name: string }[]): O {
  const { projectId, base: _base, agent: _agent, ...rest } = o;
  const name = projectId ? from.find(p => p.id === projectId)?.name.toLowerCase() : undefined;
  const next = name ? to.find(p => p.name.toLowerCase() === name)?.id : undefined;
  return { ...rest, ...(next ? { projectId: next } : {}) } as O;
}

/** Where an agent's `host` lands: this host (as before), another host (queued for it), or a refusal with the hosts. */
export type HostTarget = { kind: "here" } | { kind: "other"; hostId: string; label: string } | { kind: "refused"; message: string };

/**
 * `dispatch` / `start_workspace` `host`: a label or id from the fleet the app told this copy (server/fleet.ts). No
 * `host`, this host's own, or one host only: here, unchanged. Another host: queued for it, delivered through its own
 * copy by the app (as the Assistant's sends are). An unknown name is refused with the hosts, and nothing starts.
 */
export function resolveDispatchHost(host: string | undefined, record: FleetRecord | null, tool: string): HostTarget {
  const want = host?.trim().toLowerCase();
  if (!want || !record || record.hosts.length < 2) return { kind: "here" };
  const match = record.hosts.find(h => h.id.toLowerCase() === want || h.label.trim().toLowerCase() === want);
  if (!match) return { kind: "refused", message: `${tool}: no host named "${host!.trim()}". Hosts with Follow-up: ${record.hosts.map(h => h.label || h.id).join(", ")}. Nothing started.` };
  return match.id === record.here ? { kind: "here" } : { kind: "other", hostId: match.id, label: match.label || match.id };
}

/** The dry run's `hosts` with two hosts or more: each host with Follow-up, which one this is, and the default. */
export function hostsForDryRun(record: FleetRecord | null): { hosts: { label: string; here: boolean }[]; default: string } | null {
  if (!record || record.hosts.length < 2) return null;
  const here = record.hosts.find(h => h.id === record.here);
  return { hosts: record.hosts.map(h => ({ label: h.label || h.id, here: h.id === record.here })), default: here?.label || record.here };
}
