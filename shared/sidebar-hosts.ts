import { compareVersions, parseVersion } from "./version";
/**
 * one-list-covers-every-host (AGENTS.md invariant 356). Paseo mounts a plugin's sidebar view once, from one installation,
 * with no host in its props, while every host runs its own copy of Follow-up. The mounted view draws one list over
 * every host the app knows; this decides which copy of Follow-up is which host (the rest draw as plain rows), so the
 * answer is the same whichever copy Paseo mounted.
 */
export type SidebarHost = { readonly serverId: string; readonly label: string; readonly status: string };
export type SectionClaim = {
  /** The copy's registration key. */
  readonly key: string;
  /** The workspace ids this copy's own host lists (what its own model is built from). */
  readonly workspaceIds: readonly string[];
  /** The host a mounted surface of this copy was given, when one was. */
  readonly knownHost: string | null;
};
export type HostSection = { readonly host: SidebarHost; readonly section: string | null };

/**
 * One entry per host, in `hosts` order. A copy goes to the host whose workspace ids it lists most (refs carry each
 * workspace's host), else to the host a surface told it; a host is never drawn by two copies, and a host no copy
 * claims gets `null` (plain rows). Placement doesn't depend on the order of `sections`.
 */
export function assignHostSections(hosts: readonly SidebarHost[], refs: readonly { hostId: string; id: string }[], sections: readonly SectionClaim[]): HostSection[] {
  const known = new Set(hosts.map(h => h.serverId));
  const hostsOf = new Map<string, string[]>();
  for (const r of refs) if (known.has(r.hostId)) (hostsOf.get(r.id) ?? hostsOf.set(r.id, []).get(r.id)!).push(r.hostId);
  const ordered = [...sections].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const byHost = new Map<string, string>();
  const placed = new Set<string>();
  // Votes first: what a copy's own host lists is the strongest evidence of which host it is.
  const votes = ordered.map(s => {
    const count = new Map<string, number>();
    for (const id of s.workspaceIds) for (const h of hostsOf.get(id) ?? []) count.set(h, (count.get(h) ?? 0) + 1);
    return { key: s.key, ranked: [...count].sort((a, b) => b[1] - a[1] || hosts.findIndex(h => h.serverId === a[0]) - hosts.findIndex(h => h.serverId === b[0])) };
  }).sort((a, b) => (b.ranked[0]?.[1] ?? 0) - (a.ranked[0]?.[1] ?? 0));
  for (const v of votes) {
    const top = v.ranked.find(([h]) => !byHost.has(h));
    if (top) { byHost.set(top[0], v.key); placed.add(v.key); }
  }
  // Then a copy with no workspaces yet, by the host a surface gave it.
  for (const s of ordered) if (!placed.has(s.key) && s.knownHost && known.has(s.knownHost) && !byHost.has(s.knownHost)) { byHost.set(s.knownHost, s.key); placed.add(s.key); }
  return hosts.map(host => ({ host, section: byHost.get(host.serverId) ?? null }));
}

/** The fleet registry contract (one-list-covers-every-host): a copy registering without it draws its host as plain rows. */
export const FLEET_CONTRACT = 1;

/**
 * a-host-label-names-only-the-others (invariant 364): with two hosts or more, every host's rows carry its label except
 * the host holding most of the developer's tracked workspaces (ties: the app's host order). Never by route, so the
 * same rows read the same wherever the developer is. One host: no labels.
 */
export function labeledHosts(hosts: readonly SidebarHost[], tracked: ReadonlyMap<string, number>): Set<string> {
  if (hosts.length < 2) return new Set();
  let main: string | null = null, most = -1;
  for (const h of hosts) { const n = tracked.get(h.serverId) ?? 0; if (n > most) { most = n; main = h.serverId; } }
  return new Set(hosts.map(h => h.serverId).filter(id => id !== main));
}

/** The foot line for a host the app can't reach: its rows stay as last seen, muted. `at`: when it was last seen online. */
export function hostOfflineLine(label: string, at: number): string {
  const d = new Date(at);
  return `Can't reach ${label}. Showing what it had at ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}.`;
}

/**
 * The newest copy draws the sidebar view (one-list-covers-every-host): of the copies registered with a view, the one
 * with the highest version by semver precedence (2.8.0-beta.1 < 2.8.0-rc.0 < 2.8.0). A missing or unparsable version
 * never wins, and a copy that isn't eligible (its host left the page) is skipped, so the next newest draws. The mounted
 * copy wins ties, so equal versions draw themselves and two copies never hand off to each other. Returns the key to draw.
 */
export function newestCopy(copies: readonly { key: string; version?: string; eligible: boolean }[], selfKey: string | null): string | null {
  let best: { key: string; version: string } | null = null;
  for (const c of copies) {
    if (!c.eligible || !c.version || !parseVersion(c.version)) continue;
    const d = best ? compareVersions(c.version, best.version) : 1;
    if (d > 0 || (d === 0 && c.key === selfKey)) best = { key: c.key, version: c.version };
  }
  const self = copies.find(c => c.key === selfKey);
  // The mounted copy is never beaten by an equal version, even one registered earlier.
  if (best && self?.version && best.key !== selfKey && parseVersion(self.version) && compareVersions(best.version, self.version) === 0) return selfKey;
  return best?.key ?? selfKey;
}

/** Paseo 0.21+ floats its phone sidebar's controls (search, settings, more, +) over the bottom of the sidebar, plugin
 * views included, and tells only its own list how much room to leave (`floatingBarClearance`: the bar's 12 px gap, its
 * 48 px controls and a 48 px scrim above them). A plugin view gets no inset and can't tell whether they are there, so on
 * a phone the list always leaves that room after its last item, and anything pinned to the view's bottom (the Undo bar)
 * sits above the bar's top (`PHONE_BAR_TOP` plus a gap). On older apps, whose footer sits below the view, it is only
 * blank room at the end of the scroll (invariant 413). */
export const PHONE_END_ROOM = 108;
export const PHONE_BAR_TOP = 60;
/** The end room on a host that bounds the view above its floating controls itself: a little air, no second clearance. */
export const PHONE_BOUNDED_END_ROOM = 12;

/**
 * Paseo 0.21.2+ (#13046) bounds a plugin sidebar view above the phone's floating controls itself, so the room above
 * would leave an empty band under the last row (the end gap, invariant 413). Whether a host does is read from the
 * view's frame, not a version: `below` is the window's height under the frame's bottom. A frame that stops at least
 * the controls' height above the window's bottom is bounded (0.21.2+; also a pre-0.21 footer under the view, where the
 * room was blank scroll anyway); a frame that runs under the controls (0.21.0 and 0.21.1) keeps the room. Not measured
 * yet (null): the room, as before. `undo` is where the Undo bar sits above the view's bottom.
 */
export function phoneEnd(below: number | null): { endRoom: number; undo: number } {
  const bounded = below != null && below >= PHONE_BAR_TOP - 4;
  return bounded ? { endRoom: PHONE_BOUNDED_END_ROOM, undo: 8 } : { endRoom: PHONE_END_ROOM, undo: PHONE_BAR_TOP + 8 };
}

/** Below this the sidebar view's frame is collapsed (a desktop sidebar can hand the view a frame with no height): the list
 * no longer takes a flex share of it but draws at a height of its own (`frameFloor`). */
export const FRAME_MIN = 120;
/** The least height the list draws at when the frame collapsed, whatever room the window leaves. */
export const FRAME_FLOOR_MIN = 240;
/** The list's own height and top inset when the frame is collapsed, else null (a frame with room: the flex share, as
 * before). `top` is the frame's top in the window; `footerBottom` the bottom of Paseo's footer when the footer was laid
 * out over the frame's first `FRAME_MIN` px, so the list starts under it instead of under its icons. `floored` is the
 * height last given: a frame that only grew to hold it (an indefinite parent, its height the floored one within 1 px)
 * stays floored instead of flipping back. Any other frame with room gets its flex share back
 * (the-sidebar-list-ends-above-the-footer, invariant 413): a frame that measured short for one layout (a phone drawer's
 * first layout, the keyboard up) and then got its real height, the window less Paseo's footer, which is always shorter
 * than the floor, must end the list there, never keep the floor and run under the footer. */
export function frameFloor(f: { frame: number; top: number; windowHeight: number; footerBottom?: number | null; floored?: number | null }): { height: number; marginTop: number } | null {
  if (f.frame >= FRAME_MIN && !(f.floored != null && Math.abs(f.frame - f.floored) <= 1)) return null;
  const marginTop = f.footerBottom != null && f.footerBottom > f.top && f.footerBottom < f.top + FRAME_MIN + 80 ? Math.round(f.footerBottom - f.top) : 0;
  return { height: Math.max(FRAME_FLOOR_MIN, Math.round(f.windowHeight - f.top - marginTop - 8)), marginTop };
}
