import type { z } from "zod";

/**
 * a-client-restart-never-blanks-follow-up (invariant 213). Paseo can stop and start a plugin's client at any time: a
 * plugin reload, a reconnect with a new client, and on Paseo 0.19.0 to 0.20.2's web app every popstate navigation
 * (browser Back, Workspace Switcher's fallback; 0.20.3 keeps the client through those). The new client used to start with empty stores, so the header button, the pill, the
 * sidebar badge, Home and the workspace view vanished or drew empty until the worker's feeds answered (seconds on a
 * busy host). Each store now keeps its last state when the client stops or the app goes to the background, and the
 * next client draws from it on its first frame; the feeds' first events then replace it.
 *
 * a-phone-open-draws-the-last-sidebar (invariant 873): the records outlive the app, not just the tab. They used to live in
 * sessionStorage, which Paseo's phone app (React Native) doesn't have, so every phone open started with an empty
 * sidebar until the worker answered, and a new browser tab did too. They now live in persistent device storage:
 * localStorage on web and desktop, and Follow-up's device settings document (`follow-up-last-known`, Paseo's native
 * storage) on the phone (client/last-known.ts, client/kept-sync.ts).
 *
 * Pure: the record's shape, its size bounds and its checks.
 */

/** Bump when a kept value's meaning changes in a way its schema can't tell. */
export const LAST_KNOWN_FORMAT = 2;
/** Versioned: a format whose keys or meaning change gets a new prefix, and the old keys are dropped on start. */
export const LAST_KNOWN_PREFIX = "follow-up:last-known:v2:";
/** The 2.9 and earlier keys (sessionStorage, format 1): removed wherever they are found. */
export const LEGACY_LAST_KNOWN_PREFIX = "follow-up:last-known:";
/**
 * Per store. localStorage holds about 5 MB per origin and Paseo keeps its own state there; the phone keeps every store
 * in one native storage entry (Android's AsyncStorage reads an entry through a 2 MB window). Past this a store keeps
 * nothing.
 */
export const LAST_KNOWN_MAX_CHARS = 400_000;
/** Every store together; a store that would go past it keeps nothing (stores are kept in registration order). */
export const LAST_KNOWN_MAX_TOTAL_CHARS = 900_000;
/**
 * A record older than this is not drawn. Long enough that a phone opened the next morning draws last night's sidebar
 * at once (the feeds replace it within seconds); a record from last week shows the worker's answer instead.
 */
export const LAST_KNOWN_MAX_AGE_MS = 3 * 24 * 3600_000;

/** `host`: the Paseo host (serverId) whose client kept it, when that client knew it. */
type Record = { format: number; at: number; value: unknown; host?: string };

/** The stored text for `value`, or null when there is nothing to keep or it is too large to keep. */
export function encodeLastKnown(value: unknown, now: number, maxChars = LAST_KNOWN_MAX_CHARS, host: string | null = null): string | null {
  if (value === null || value === undefined) return null;
  let text: string;
  try { text = JSON.stringify({ format: LAST_KNOWN_FORMAT, at: now, value, ...(host ? { host } : {}) } satisfies Record); } catch { return null; }
  return text.length <= maxChars ? text : null;
}

/**
 * The kept value if it is this format, recent, kept for this host and still matches `schema` (a Follow-up update can
 * change a shape). A record and a reader that both know their host must name the same one: the desktop app switching
 * from one host to another in the same page never draws the first host's lists under the second. When either side
 * doesn't know its host, one host per page is assumed, as `lastKnownAllowed` already ensures.
 */
export function decodeLastKnown<S extends z.ZodTypeAny>(text: string | null, schema: S, now: number, maxAgeMs = LAST_KNOWN_MAX_AGE_MS, host: string | null = null): z.output<S> | null {
  if (!text) return null;
  let record: Partial<Record>;
  try { record = JSON.parse(text) as Partial<Record>; } catch { return null; }
  if (!record || record.format !== LAST_KNOWN_FORMAT || typeof record.at !== "number" || now - record.at > maxAgeMs || record.at - now > 60_000) return null;
  if (host && typeof record.host === "string" && record.host !== host) return null;
  const parsed = schema.safeParse(record.value);
  return parsed.success ? parsed.data : null;
}

/** The host a stored record was kept for, or null (none named, or not a record). */
export function keptHost(text: string | null): string | null {
  if (!text) return null;
  try { const h = (JSON.parse(text) as { host?: unknown }).host; return typeof h === "string" ? h : null; } catch { return null; }
}

/** The serverId in a Paseo route (`/h/<serverId>/…`), or null. */
export function routeHost(pathname: string | null | undefined): string | null {
  const m = /^\/h\/([^/?#]+)/.exec(pathname ?? "");
  if (!m) return null;
  try { return decodeURIComponent(m[1]!); } catch { return null; }
}

/**
 * Whose state is kept (a-restart-with-two-hosts-draws-every-host, which amends invariant 213). One page can run
 * Follow-up for several hosts (the desktop app with two hosts), and a copy isn't told its host when it starts. One
 * host: the records are kept and drawn as above, on the first frame. Several: each copy keeps its records under its own
 * host's keys (`hostedKey`) once it knows its host (a mounted surface's `host.id`, its place in the merged list, or
 * its worker's `fleet.here`), and the fleet marks (`fleetMarkKey`, one per host) say the page had several hosts, so the next
 * page's copies wait for their host before they draw, and draw only their own.
 */
export function lastKnownAllowed(aliveClients: number): boolean {
  return aliveClients <= 1;
}

/**
 * The fleet marks: one entry per host that kept records on this device in a page with several hosts, holding when it
 * last did. One key per host (invariant 314): two copies writing one shared map would drop each other's host.
 */
const FLEET_MARK_PREFIX = `${LAST_KNOWN_PREFIX}fleet:`;
const HOSTED_PREFIX = `${LAST_KNOWN_PREFIX}host:`;
/** One host's fleet mark. */
export const fleetMarkKey = (host: string): string => `${FLEET_MARK_PREFIX}${encodeURIComponent(host)}`;
export const isFleetMarkKey = (key: string): boolean => key.startsWith(FLEET_MARK_PREFIX);
/** One host's record of one store, in a page with several hosts. */
export const hostedKey = (host: string, name: string): string => `${HOSTED_PREFIX}${encodeURIComponent(host)}:${name}`;
export const isHostedKey = (key: string): boolean => key.startsWith(HOSTED_PREFIX);
/** The host a hosted key belongs to, or null for any other key. */
export function hostOfKey(key: string): string | null {
  if (!isHostedKey(key)) return null;
  const rest = key.slice(HOSTED_PREFIX.length); const at = rest.indexOf(":");
  if (at <= 0) return null;
  try { return decodeURIComponent(rest.slice(0, at)); } catch { return null; }
}

export const encodeFleetMark = (at: number): string => JSON.stringify({ format: LAST_KNOWN_FORMAT, at });
/** When a fleet mark's host last kept, or null for a mark past `LAST_KNOWN_MAX_AGE_MS`, from the future, or unreadable. */
export function decodeFleetMark(text: string | null, now: number): number | null {
  if (!text) return null;
  try {
    const m = JSON.parse(text) as { format?: unknown; at?: unknown };
    return m.format === LAST_KNOWN_FORMAT && typeof m.at === "number" && now - m.at <= LAST_KNOWN_MAX_AGE_MS && m.at - now <= 60_000 ? m.at : null;
  } catch { return null; }
}
/** Every host with a fresh fleet mark among `keys`, each with when it last kept. */
export function readFleetMarks(keys: Iterable<string>, get: (key: string) => string | null, now: number): Map<string, number> {
  const out = new Map<string, number>();
  for (const k of keys) {
    if (!isFleetMarkKey(k)) continue;
    const at = decodeFleetMark(get(k), now); if (at === null) continue;
    try { out.set(decodeURIComponent(k.slice(FLEET_MARK_PREFIX.length)), at); } catch { /* not a mark */ }
  }
  return out;
}
/** Whether the marker says the last page had several hosts (two or more kept recently). */
export const fleetMarked = (hosts: ReadonlyMap<string, number>): boolean => hosts.size > 1;
/** One host's share of `LAST_KNOWN_MAX_TOTAL_CHARS` when `hosts` keep on one device (the phone keeps them in one entry). */
export const hostShare = (hosts: number): number => Math.floor(LAST_KNOWN_MAX_TOTAL_CHARS / Math.max(1, hosts));
