import type { z } from "zod";
import { LAST_KNOWN_MAX_AGE_MS, LAST_KNOWN_MAX_CHARS, LAST_KNOWN_MAX_TOTAL_CHARS, LAST_KNOWN_PREFIX, LEGACY_LAST_KNOWN_PREFIX, decodeLastKnown, encodeLastKnown, keptHost, lastKnownAllowed, routeHost } from "../shared/last-known";

/**
 * a-client-restart-never-blanks-follow-up (invariant 213, shared/last-known.ts). A store registers what it would keep;
 * `keepLastKnown()` writes every store's value when the client stops, the page hides or the app goes to the
 * background, never on a feed push. `recallLastKnown()` hands one store's value to the next client's first frame.
 *
 * a-phone-open-draws-the-last-sidebar (invariant 873): where the records live. Web and desktop: localStorage, read
 * synchronously, so the first frame draws them. The phone (no localStorage): Follow-up's device settings document,
 * which only a mounted surface can read (client/kept-sync.ts); until it has loaded, `recallLastKnown` holds the store's
 * `late` callback and calls it once the document arrives, unless the store's own data came first (it cancels).
 * Storage failures (quota, private mode, no storage at all) keep nothing and draw as before.
 */

/** Live Follow-up clients on this page. On `globalThis`: Paseo evaluates the bundle again on each restart. */
type Alive = { count: number };
const alive = (): Alive => ((globalThis as { __followUpClients?: Alive }).__followUpClients ??= { count: 0 });

/** The few calls the records need: localStorage's, or the phone's in-memory copy of the device document. */
export type KeptStorage = { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void; keys(): string[] };

const webStorage = (): KeptStorage | null => {
  try {
    const s = (globalThis as { localStorage?: Storage }).localStorage;
    if (!s || typeof s.getItem !== "function") return null;
    return { getItem: k => s.getItem(k), setItem: (k, v) => s.setItem(k, v), removeItem: k => s.removeItem(k), keys: () => Array.from({ length: s.length }, (_, i) => s.key(i) ?? "").filter(Boolean) };
  } catch { return null; }
};

/**
 * The phone's copy of the device document, on `globalThis` so a restarted client (Paseo evaluates the bundle again)
 * finds what the app already loaded. `loaded` is false until a mounted surface read the document; `save` is the
 * mounted surface's writer (kept-sync.ts), null while none is mounted.
 */
type Device = { records: Map<string, string>; loaded: boolean; save: ((records: Record<string, string>) => void) | null; waiting: Set<() => void> };
const device = (): Device => ((globalThis as { __followUpKeptDevice?: Device }).__followUpKeptDevice ??= { records: new Map(), loaded: false, save: null, waiting: new Set() });
/** Whether this app keeps records in the device document (set by kept-sync.ts where the host offers one). */
let deviceExpected = false;
export function expectDeviceRecords(on: boolean): void { deviceExpected = on; }

const deviceStorage = (): KeptStorage => {
  const d = device();
  return { getItem: k => d.records.get(k) ?? null, setItem: (k, v) => { d.records.set(k, v); }, removeItem: k => { d.records.delete(k); }, keys: () => [...d.records.keys()] };
};

/** Where the records live on this app: localStorage, else the device document, else nowhere. */
const storage = (): KeptStorage | null => webStorage() ?? (deviceExpected ? deviceStorage() : null);
/** Whether `storage()` can be read now (the device document may still be loading). */
const readable = (): boolean => !!webStorage() || (deviceExpected && device().loaded);

/** The device document arrived (kept-sync.ts): what it holds becomes readable and waiting stores draw it. */
export function loadDeviceRecords(records: Record<string, string>): void {
  const d = device();
  if (d.loaded) return;
  for (const [k, v] of Object.entries(records)) if (k.startsWith(LAST_KNOWN_PREFIX) && !d.records.has(k)) d.records.set(k, v);
  d.loaded = true;
  const waiting = [...d.waiting]; d.waiting.clear();
  for (const w of waiting) { try { w(); } catch { /* one store's failure never blocks the others */ } }
}
/** The mounted surface that can save the device document (kept-sync.ts), or null when it unmounts. */
export function setDeviceSaver(save: Device["save"]): void { device().save = save; }
/** Tests: the phone app reopened (nothing loaded yet; the document is what the device kept). */
export function resetDeviceRecords(): void { const d = device(); d.records.clear(); d.loaded = false; d.save = null; d.waiting.clear(); }

const sources = new Map<string, () => unknown>();
/**
 * This client's host: the serverId a mounted surface was given (`noteLastKnownHost`), else the one in the route when
 * the client started. Records carry it, and a client that knows its host draws only records kept for it.
 */
let host: string | null = null;
const pathname = (): string | null => { try { return (globalThis as { location?: { pathname?: string } }).location?.pathname ?? null; } catch { return null; } };

/** Counts this client as alive until the returned stop; with two alive (two hosts), what was kept is dropped. */
export function startLastKnownClient(): () => void {
  host = routeHost(pathname());
  dropLegacy();
  const a = alive();
  a.count++;
  if (!lastKnownAllowed(a.count)) clearLastKnown();
  return () => { a.count = Math.max(0, a.count - 1); };
}

/**
 * The store's last value, if one was kept on this device and still fits `schema`. Where the records are still loading
 * (the phone, before a surface mounted), returns null and calls `late` with the value once they arrive; the returned
 * `cancel` (call it when the store's own data comes first, and when it stops) drops that call.
 */
export function recallLastKnown<S extends z.ZodTypeAny>(name: string, schema: S, late?: (value: z.output<S>) => void, now = Date.now()): { value: z.output<S> | null; cancel: () => void } {
  const none = { value: null, cancel: () => undefined };
  if (!lastKnownAllowed(alive().count)) return none;
  const read = (at: number) => { try { return decodeLastKnown(storage()?.getItem(LAST_KNOWN_PREFIX + name) ?? null, schema, at, LAST_KNOWN_MAX_AGE_MS, host); } catch { return null; } };
  if (readable() || !deviceExpected) return { value: read(now), cancel: () => undefined };
  if (!late) return none;
  const d = device();
  const wait = () => { if (!lastKnownAllowed(alive().count)) return; const v = read(Date.now()); if (v != null) late(v); };
  d.waiting.add(wait);
  return { value: null, cancel: () => { d.waiting.delete(wait); } };
}

/** The host a mounted surface of this client was given (`props.host.id`): what this client keeps is that host's. */
export function noteLastKnownHost(id: string | null | undefined): void { if (id) { host = id; noted = id; } }
/** Only a host a mounted surface named (never the route's, which is whichever host is on screen). */
let noted: string | null = null;
export const notedHost = (): string | null => noted;

/** Registers what `name` keeps; read only when the client stops, the page hides or the app goes to the background. */
export function registerLastKnown(name: string, read: () => unknown): () => void {
  sources.set(name, read);
  return () => { if (sources.get(name) === read) sources.delete(name); };
}

/**
 * Writes every registered store's value. A value too large, past the total, or unreadable removes its record instead.
 * Records kept for another host are dropped once this host keeps something (one host's records at a time).
 */
export function keepLastKnown(now = Date.now()): void {
  const s = storage(); if (!s) return;
  // The phone before its document loaded: writing now would save over what the device kept with nothing.
  if (!readable()) return;
  if (!lastKnownAllowed(alive().count)) { clearLastKnown(); return; }
  let total = 0; let wrote = false;
  for (const [name, read] of sources) {
    const key = LAST_KNOWN_PREFIX + name;
    try {
      const text = encodeLastKnown(read(), now, LAST_KNOWN_MAX_CHARS, host);
      if (text && total + text.length <= LAST_KNOWN_MAX_TOTAL_CHARS) { s.setItem(key, text); total += text.length; wrote = true; }
      // Nothing to keep clears this host's record, never another host's (switching back draws that host's own).
      else if (text || !keptForOtherHost(s.getItem(key))) s.removeItem(key);
    } catch { try { s.removeItem(key); } catch { /* storage unavailable */ } }
  }
  if (wrote && host) for (const k of s.keys()) if (k.startsWith(LAST_KNOWN_PREFIX) && keptForOtherHost(s.getItem(k))) s.removeItem(k);
  saveDevice();
}

const keptForOtherHost = (text: string | null): boolean => { const kept = keptHost(text); return !!kept && !!host && kept !== host; };

/** The phone: hands the records to the mounted surface's writer (a no-op on web, where localStorage already has them). */
const saveDevice = () => {
  if (webStorage() || !deviceExpected) return;
  const d = device(); if (!d.loaded || !d.save) return;
  try { d.save(Object.fromEntries(d.records)); } catch { /* kept in memory; the next keep tries again */ }
};

export function clearLastKnown(): void {
  const s = storage(); if (!s) return;
  try { for (const k of s.keys()) if (k.startsWith(LAST_KNOWN_PREFIX)) s.removeItem(k); } catch { /* storage unavailable */ }
  saveDevice();
}

/** The 2.9 and earlier records (sessionStorage, and any localStorage left over): never read again, so removed. */
function dropLegacy(): void {
  for (const get of [() => (globalThis as { sessionStorage?: Storage }).sessionStorage, () => (globalThis as { localStorage?: Storage }).localStorage]) {
    try {
      const s = get(); if (!s || typeof s.key !== "function") continue;
      for (let i = s.length - 1; i >= 0; i--) { const k = s.key(i); if (k?.startsWith(LEGACY_LAST_KNOWN_PREFIX) && !k.startsWith(LAST_KNOWN_PREFIX)) s.removeItem(k); }
    } catch { /* storage unavailable */ }
  }
}
