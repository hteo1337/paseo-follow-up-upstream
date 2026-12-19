import { useEffect, useSyncExternalStore } from "react";
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { settingsFeed, settingsSyncApplyRpc, settingsSyncRpc, settingsUseHostRpc } from "../shared/contracts";
import {
  SETTINGS_SYNC_CONTRACT, canonical, fieldWords, firstMeeting, offerOrder, planCatchUp, valueWords,
  type Difference, type SyncCopy, type SyncView, type SyncWrite,
} from "../shared/settings-sync";
import { openFeed, type Feed } from "./feeds";

/**
 * your-settings-are-the-same-on-every-host (invariant 481), the app's side. Only the app sees every host, so while a
 * surface that knows the fleet is on screen (Settings' host bar, the merged Home) it keeps every copy's settings the
 * same: it reads each copy's fields with their stamps (pushed by `follow.settings-feed`, so nothing polls; read once on
 * Paseo 0.15), writes each field's newest value where it differs (`planCatchUp`), carries out a first-meeting choice
 * (the card's, or an agent's `use_host_settings`), and hands every copy what it saw for `settings_hosts`. State lives
 * on `globalThis`, which every host's copy shares, so one loop serves the page however many copies mount a surface.
 */
export type SettingsSyncCopy = {
  hostId: string;
  label: string;
  online: boolean;
  rpc: PluginClientContext["rpc"];
  /** For the feed; absent (an older copy, a test), the view is read with the RPC. */
  client?: PluginClientContext;
};
type Call = <I, O>(contract: unknown, input: I) => Promise<O>;
const call = (c: SettingsSyncCopy) => c.rpc as unknown as Call;

export type SyncState = {
  /** Hosts whose copy keeps settings the same (online or not), in Paseo's order. */
  synced: { hostId: string; label: string; online: boolean }[];
  /** Hosts whose copy answered without the sync (an older Follow-up). */
  older: { hostId: string; label: string }[];
  /** Fields set differently before stamps existed: the first-meeting card. */
  unsettled: Difference[];
  /** The hosts the card offers, the one with most tracked workspaces first. */
  offer: { hostId: string; label: string; tracked: number }[];
  /** A choice is being carried out (or waits for a host to come online). */
  pending: boolean;
};
const EMPTY: SyncState = { synced: [], older: [], unsettled: [], offer: [], pending: false };

type Shared = {
  copies: readonly SettingsSyncCopy[];
  views: Map<string, SyncView>;
  /** Hosts whose copy refused the sync's read while online: an older Follow-up. */
  older: Set<string>;
  feeds: Map<string, { client: PluginClientContext; feed: Feed | null }>;
  state: SyncState;
  version: number;
  listeners: Set<() => void>;
  owners: number;
  timer: ReturnType<typeof setTimeout> | null;
  running: Promise<void> | null;
  again: boolean;
  summaries: Map<string, string>;
};
const shared = (): Shared => ((globalThis as { __followUpSettingsSync?: Shared }).__followUpSettingsSync ??= {
  copies: [], views: new Map(), older: new Set(), feeds: new Map(), state: EMPTY, version: 0, listeners: new Set(), owners: 0, timer: null, running: null, again: false, summaries: new Map(),
});
const publish = (s: Shared, next: SyncState) => { if (canonical(next) === canonical(s.state)) return; s.state = next; s.version++; for (const l of [...s.listeners]) l(); };
const sub = (l: () => void) => { const s = shared(); s.listeners.add(l); return () => { s.listeners.delete(l); }; };

/** What Settings and Home draw: the top line's hosts and the first-meeting card. */
export function useSettingsSyncState(): SyncState {
  const s = shared();
  useSyncExternalStore(sub, () => s.version, () => s.version);
  return s.state;
}

/** Tests only. */
export function resetSettingsSync(): void { const s = shared(); for (const f of s.feeds.values()) f.feed?.stop(); s.feeds.clear(); s.views.clear(); s.older.clear(); s.summaries.clear(); s.copies = []; s.owners = 0; s.state = EMPTY; s.version++; }

const hidden = () => { try { return (globalThis as { document?: { hidden?: boolean } }).document?.hidden === true; } catch { return false; } };

/** Runs one catch-up soon (coalesced): a feed pushed, the copies changed, or a choice was made. */
export function syncSoon(delay = 250): void {
  const s = shared();
  if (s.timer) return;
  s.timer = setTimeout(() => { s.timer = null; void syncNow().catch(() => undefined); }, delay);
}

/** One catch-up pass now (tests call it directly). Passes never overlap; a request during one runs one more. */
export function syncNow(now = Date.now()): Promise<void> {
  const s = shared();
  if (s.running) { s.again = true; return s.running; }
  s.running = (async () => {
    do { s.again = false; await pass(s, now); } while (s.again);
  })().finally(() => { s.running = null; });
  return s.running;
}

async function pass(s: Shared, now: number): Promise<void> {
  const copies = s.copies;
  if (copies.length < 2) { publish(s, EMPTY); return; }
  // Read what no feed has delivered (Paseo 0.15, a copy that just came online).
  await Promise.all(copies.filter(c => c.online && !s.views.has(c.hostId) && !s.older.has(c.hostId)).map(async c => {
    const view = await call(c)<object, SyncView>(settingsSyncRpc, {}).catch(() => null);
    if (view && view.contract >= SETTINGS_SYNC_CONTRACT) s.views.set(c.hostId, view); else if (!view) s.older.add(c.hostId);
  }));
  const live: SyncCopy[] = copies.filter(c => c.online && s.views.has(c.hostId)).map(c => ({ hostId: c.hostId, label: c.label, view: s.views.get(c.hostId)! }));
  const plan = planCatchUp(live);
  const writes = new Map<string, Record<string, SyncWrite>>(plan.writes);
  let unsettled = plan.unsettled;
  // A first-meeting choice (the card's or an agent's), newest first: carried out once every synced copy is online.
  const choice = live.map(c => ({ c, choice: c.view.choice })).filter(x => x.choice).sort((a, b) => b.choice!.at - a.choice!.at)[0] ?? null;
  const allOnline = copies.filter(c => !s.older.has(c.hostId)).every(c => c.online && s.views.has(c.hostId));
  const doneChoice = new Map<string, number>();
  if (choice?.choice && allOnline && live.some(c => c.hostId === choice.choice!.hostId)) {
    for (const [host, w] of firstMeeting(live, unsettled, choice.choice.hostId, now)) writes.set(host, { ...writes.get(host), ...w });
    for (const x of live) if (x.view.choice) doneChoice.set(x.hostId, x.view.choice.at);
    unsettled = [];
  }
  const summaryOf = (here: string) => ({
    at: now,
    hosts: copies.map(c => ({ id: c.hostId, label: c.label, online: c.online, synced: !s.older.has(c.hostId), here: c.hostId === here })),
    differ: unsettled.slice(0, 200).map(d => ({ key: d.key, setting: fieldWords(d.key).slice(0, 300), values: d.values.map(v => ({ host: v.label, hostId: v.hostId, value: valueWords(v.value) })) })),
  });
  await Promise.all(live.map(async x => {
    const copy = copies.find(c => c.hostId === x.hostId)!;
    const fields = writes.get(x.hostId) ?? {};
    const summary = summaryOf(x.hostId);
    // The summary goes when it changed (its time aside), so an idle page sends nothing.
    const summaryKey = canonical({ ...summary, at: 0 });
    const sendSummary = s.summaries.get(x.hostId) !== summaryKey;
    if (!Object.keys(fields).length && !sendSummary && !doneChoice.has(x.hostId)) return;
    const out = await call(copy)<object, { written: string[] }>(settingsSyncApplyRpc, { fields, ...(sendSummary ? { summary } : {}), ...(doneChoice.has(x.hostId) ? { doneChoice: doneChoice.get(x.hostId) } : {}) }).catch(() => null);
    if (out) s.summaries.set(x.hostId, summaryKey);
    // Its feed pushes the new values; without one, read it again on the next pass.
    if (out?.written.length && !s.feeds.get(x.hostId)?.feed) s.views.delete(x.hostId);
  }));
  const hosts = copies.map(c => ({ hostId: c.hostId, label: c.label, online: c.online }));
  publish(s, {
    synced: hosts.filter(h => !s.older.has(h.hostId)),
    older: hosts.filter(h => s.older.has(h.hostId)).map(({ hostId, label }) => ({ hostId, label })),
    unsettled,
    offer: offerOrder(live).map(c => ({ hostId: c.hostId, label: c.label, tracked: c.view.tracked })),
    pending: !!choice?.choice && !doneChoice.size,
  });
}

/** The first-meeting card's choice: recorded on the chosen host's copy (as an agent's `use_host_settings` is), then carried out. */
export async function chooseSettingsHost(hostId: string, now = Date.now()): Promise<void> {
  const s = shared();
  const copy = s.copies.find(c => c.hostId === hostId && c.online) ?? s.copies.find(c => c.online && s.views.has(c.hostId));
  if (!copy) throw new Error("No host with Follow-up is online.");
  await call(copy)(settingsUseHostRpc, { host: hostId });
  s.views.delete(copy.hostId);
  await syncNow(now);
}

/**
 * Keeps every copy's settings the same while the surface is mounted: one feed per copy (opened once for the page),
 * a pass whenever one pushes, when the copies change and when the page shows again. With fewer than two copies it does
 * nothing (one host: nothing changes).
 */
export function useSettingsSync(copies: readonly SettingsSyncCopy[]): void {
  const key = copies.map(c => `${c.hostId}:${c.online}:${c.label}:${c.client ? 1 : 0}`).join("|");
  useEffect(() => {
    if (copies.length < 2) return;
    const s = shared();
    s.owners++;
    s.copies = copies;
    // Feeds follow the copies: open one for each new online copy, close those that left or went offline.
    for (const [hostId, f] of s.feeds) if (!copies.some(c => c.hostId === hostId && c.online && c.client === f.client)) { f.feed?.stop(); s.feeds.delete(hostId); s.views.delete(hostId); }
    for (const c of copies) {
      if (!c.online) { s.views.delete(c.hostId); continue; }
      if (s.feeds.has(c.hostId) || !c.client) continue;
      const feed = openFeed(c.client, settingsFeed, {}, {
        event: view => { if (view.contract >= SETTINGS_SYNC_CONTRACT) { s.views.set(c.hostId, view); s.older.delete(c.hostId); syncSoon(); } },
        down: () => { s.views.delete(c.hostId); },
      });
      s.feeds.set(c.hostId, { client: c.client, feed });
    }
    syncSoon(0);
    const onShow = () => { if (!hidden()) syncSoon(); };
    const doc = (globalThis as { document?: { addEventListener?(t: string, f: () => void): void; removeEventListener?(t: string, f: () => void): void } }).document;
    doc?.addEventListener?.("visibilitychange", onShow);
    return () => {
      doc?.removeEventListener?.("visibilitychange", onShow);
      if (--s.owners > 0) return;
      for (const f of s.feeds.values()) f.feed?.stop();
      s.feeds.clear(); s.views.clear();
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
}
