import { assignHostSections, type SectionClaim, type SidebarHost } from "./sidebar-hosts";

/**
 * settings-name-their-host (AGENTS.md invariant 453). Every host runs its own copy of Follow-up with its own settings
 * (the host settings documents and plugin-data files), and Paseo opens a plugin's settings per host. With two hosts or
 * more that have Follow-up, every settings screen names the host it belongs to and links to each other host's own
 * settings. With one, nothing is drawn.
 */
export type SettingsHostLink = { readonly serverId: string; readonly label: string; readonly offline: boolean; readonly key: string };
export type SettingsHostLine = { readonly title: string; readonly line: string; readonly others: readonly SettingsHostLink[] };

/** A host's name as Paseo labels it; a blank label falls back to its id, so the line never reads "Settings for ". */
const nameOf = (h: { serverId: string; label: string }) => h.label.trim() || h.serverId;

/**
 * Which hosts have Follow-up: every copy registered on the page placed on its host (`assignHostSections`), with this
 * copy on the host its screen was given, the one thing it knows for sure (placed first, so no other copy takes it). A host no copy claims
 * (no Follow-up, or a copy that never registered) is left out.
 */
export function followUpHosts(hosts: readonly SidebarHost[], refs: readonly { hostId: string; id: string }[], claims: readonly SectionClaim[], own: { key: string; hostId: string }): { host: SidebarHost; key: string }[] {
  const mine = hosts.find(h => h.serverId === own.hostId);
  const rest = assignHostSections(hosts.filter(h => h !== mine), refs, claims.filter(c => c.key !== own.key))
    .flatMap(p => p.section === null ? [] : [{ host: p.host, key: p.section }]);
  return mine ? [{ host: mine, key: own.key }, ...rest] : rest;
}

/**
 * The line on top of a settings screen: `null` unless two hosts or more have Follow-up (one host: nothing changes).
 * `hosts` are the hosts with Follow-up (`followUpHosts`); `own` is the host this screen belongs to.
 */
export function settingsHostLine(own: { serverId: string; label: string }, hosts: readonly { host: SidebarHost; key: string }[]): SettingsHostLine | null {
  const others = hosts.filter(h => h.host.serverId !== own.serverId);
  if (!others.length) return null;
  const links = others.map(h => ({ serverId: h.host.serverId, label: nameOf(h.host), offline: h.host.status !== "online", key: h.key }));
  return {
    title: `Settings for ${nameOf(own)}`,
    line: "Each host has its own Follow-up settings.",
    others: links,
  };
}

/** The link to another host's settings. */
export const otherHostLink = (l: SettingsHostLink) => `Open settings for ${l.label}${l.offline ? " (offline)" : ""}`;
