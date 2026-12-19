import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { lazySchema } from "../shared/lazy-schema";
import {
  SETTINGS_SYNC_CONTRACT, SYNC_DIFFER_MAX, SYNC_HOSTS_MAX, canonical, familyOf, fieldKey, hashValue, parseKey, stampSchema, syncedFields,
  type SettingStore, type Stamp, type SyncView, type SyncWrite,
} from "../shared/settings-sync";
import { atomic } from "./overseer";

/**
 * your-settings-are-the-same-on-every-host (invariant 481), the worker's side. Each settings store is one adapter that
 * reads its synced fields as flat keys (`shared/settings-sync.ts` `fieldKey`) and writes them back through the store's
 * own path. The worker stamps a field when its value changes (`observe`: a hash per field in `settings-sync.json`, so
 * every way a setting changes counts, the screen, an agent's tool or an older path, without touching each setter), and
 * takes the app's catch-up writes only when they are newer (`apply`). It never talks to another host.
 */

/** One store as the sync sees it. A value `undefined` (or null) is unset: the store's default. */
export type SyncAdapter = {
  store: SettingStore;
  /** The key families this adapter holds (`display.home_sort`, `agents.roles`). */
  families: readonly string[];
  read(): Promise<Record<string, unknown>>;
  /** Writes these keys; null resets one to its default. Returns the keys it could not hold (a project this host lacks). */
  write(values: Record<string, unknown>): Promise<string[] | void>;
};

const choiceSchema = lazySchema(() => z.object({ hostId: z.string(), at: z.number(), by: z.string().max(200) }));
/** What the app last told this copy about the other hosts (for `settings_hosts`). */
export const syncSummarySchema = lazySchema(() => z.object({
  at: z.number(),
  hosts: z.array(z.object({ id: z.string(), label: z.string(), online: z.boolean(), synced: z.boolean(), here: z.boolean() })).max(SYNC_HOSTS_MAX),
  differ: z.array(z.object({ key: z.string(), setting: z.string(), values: z.array(z.object({ host: z.string(), hostId: z.string(), value: z.string() })) })).max(SYNC_DIFFER_MAX),
}));
export type SyncSummary = z.infer<typeof syncSummarySchema>;
const fileSchema = lazySchema(() => z.object({
  version: z.literal(1),
  /** False until the first observation: fields seen then are stamped `at: 0` (saved before stamps existed). */
  baselined: z.boolean(),
  fields: z.record(z.string(), stampSchema),
  choice: choiceSchema.nullable(),
  summary: syncSummarySchema.nullable(),
}));
type SyncFile = z.infer<typeof fileSchema>;
const EMPTY: SyncFile = { version: 1, baselined: false, fields: {}, choice: null, summary: null };

export class SettingsSync {
  private file: SyncFile = EMPTY;
  private loaded: Promise<void> | null = null;
  private writing: Promise<void> = Promise.resolve();
  /** Observations and applies run one after another, so a stamp never races the write it describes. */
  private tail: Promise<unknown> = Promise.resolve();
  /** Called when a field's stamp moved (the feed pushes, the app catches up). */
  onChange: (() => void) | null = null;
  constructor(private d: { directory: string; adapters: readonly SyncAdapter[]; here: () => string | null; tracked: () => Promise<number>; now?: () => number }) {}
  private now() { return this.d.now?.() ?? Date.now(); }
  private get path() { return join(this.d.directory, "settings-sync.json"); }
  load(): Promise<void> {
    return this.loaded ??= (async () => { try { this.file = fileSchema.parse(JSON.parse(await readFile(this.path, "utf8"))); } catch { this.file = EMPTY; } })();
  }
  private save() { const value = this.file; this.writing = this.writing.then(() => atomic(this.path, value)).catch(error => console.warn(`[follow-up] settings-sync.json: ${String((error as Error)?.message ?? error)}`)); }
  flush(): Promise<void> { return this.tail.then(() => this.writing); }
  private serial<T>(work: () => Promise<T>): Promise<T> { const next = this.tail.then(work); this.tail = next.catch(() => undefined); return next; }

  families(): string[] { return [...new Set(this.d.adapters.flatMap(a => a.families))]; }
  private async readAll(): Promise<Record<string, unknown>> {
    const parts = await Promise.all(this.d.adapters.map(a => a.read().catch(error => { console.warn(`[follow-up] settings sync: ${a.store} unreadable (${String((error as Error)?.message ?? error)})`); return null; })));
    // An unreadable store is left out (unknown is not off, invariant 7): its fields neither stamp nor sync this round.
    const out: Record<string, unknown> = {};
    parts.forEach((p, i) => { if (!p) { for (const f of this.d.adapters[i]!.families) out[`!${f}`] = true; return; } Object.assign(out, p); });
    return out;
  }
  private unreadable(values: Record<string, unknown>, key: string) { return values[`!${familyOf(key)}`] === true; }

  /**
   * Stamps every field whose value changed since it was last seen: now, from this host. The very first observation
   * records what is there with `at: 0` (saved before stamps existed); after it, a key that appears is a change too.
   */
  observe(): Promise<boolean> { return this.serial(() => this.observeNow()); }
  private async observeNow(): Promise<boolean> {
    await this.load();
    const values = await this.readAll();
    const first = !this.file.baselined;
    const fields = { ...this.file.fields };
    let changed = false;
    const keys = new Set([...Object.keys(values).filter(k => !k.startsWith("!")), ...Object.keys(fields)]);
    for (const key of keys) {
      if (this.unreadable(values, key)) continue;
      const value = values[key] ?? null;
      const h = hashValue(value);
      const was = fields[key];
      if (was?.h === h) continue;
      if (!was && value === null) continue;
      fields[key] = first ? { h, at: 0, host: null } : { h, at: this.now(), host: this.d.here() };
      changed = true;
    }
    if (changed || first) { this.file = { ...this.file, baselined: true, fields }; this.save(); }
    if (changed && !first) this.onChange?.();
    return changed;
  }

  /** What the app reads (`follow.settings-sync`, `follow.settings-feed`): every synced field with its stamp. */
  view(): Promise<SyncView> {
    return this.serial(async () => {
      await this.observeNow();
      const values = await this.readAll();
      const fields: SyncView["fields"] = {};
      for (const [key, stamp] of Object.entries(this.file.fields)) {
        if (this.unreadable(values, key)) continue;
        const value = values[key] ?? null;
        fields[key] = { value, at: stamp.at, host: stamp.host, ...(value === null ? { unset: true } : {}) };
      }
      return { contract: SETTINGS_SYNC_CONTRACT, fields, families: this.families(), tracked: await this.d.tracked().catch(() => 0), choice: this.file.choice };
    });
  }

  /**
   * The app's catch-up: each write lands only when its stamp is newer than this field's (or equal and unstamped, the
   * silent take of a host still on the default). The field keeps the stamp it came with, so the newest change stays
   * the newest everywhere and nothing ping-pongs. Returns the keys written.
   */
  apply(writes: Record<string, SyncWrite>): Promise<string[]> {
    return this.serial(async () => {
      await this.observeNow();
      const families = new Set(this.families());
      const due: Record<string, SyncWrite> = {};
      for (const [key, w] of Object.entries(writes)) {
        if (!parseKey(key) || !families.has(familyOf(key))) continue;
        const local: Stamp | undefined = this.file.fields[key];
        if (local && (w.at < local.at || (w.at === local.at && local.h === hashValue(w.value)))) continue;
        due[key] = w;
      }
      if (!Object.keys(due).length) return [];
      const written: string[] = [];
      for (const a of this.d.adapters) {
        const mine = Object.entries(due).filter(([k]) => a.families.includes(familyOf(k)));
        if (!mine.length) continue;
        const refused = new Set((await a.write(Object.fromEntries(mine.map(([k, w]) => [k, w.value ?? null])))) ?? []);
        for (const [k] of mine) if (!refused.has(k)) written.push(k);
      }
      // Stamp what the stores now hold (a store may normalise a value), with the stamp each write carried.
      const values = await this.readAll();
      const fields = { ...this.file.fields };
      for (const k of written) fields[k] = { h: hashValue(values[k] ?? null), at: due[k]!.at, host: due[k]!.host };
      this.file = { ...this.file, baselined: true, fields };
      this.save();
      return written;
    });
  }

  // ---------- the first meeting, for agents ----------

  /** The app's summary of the hosts and what differs, kept for `settings_hosts`. */
  setSummary(summary: SyncSummary | null): void { void this.load().then(() => { if (canonical(this.file.summary) === canonical(summary)) return; this.file = { ...this.file, summary }; this.save(); }); }
  async summary(): Promise<SyncSummary | null> { await this.load(); return this.file.summary; }
  /** An agent's (or the card's) choice: use `hostId`'s settings everywhere, carried out by the app the next time it sees every host. */
  async choose(hostId: string, by: string): Promise<void> { await this.load(); this.file = { ...this.file, choice: { hostId, at: this.now(), by } }; this.save(); this.onChange?.(); }
  async clearChoice(at: number): Promise<void> { await this.load(); if (this.file.choice && this.file.choice.at <= at) { this.file = { ...this.file, choice: null }; this.save(); } }
  async choice(): Promise<SyncFile["choice"]> { await this.load(); return this.file.choice; }
}

// ---------- adapters ----------

const isUnset = (value: unknown, fallback: unknown) => value === undefined || value === null || canonical(value) === canonical(fallback);

/**
 * A Paseo host settings document (`display`, `questions`) read and written through the worker's bridge, as
 * `set_display` writes it. A field at its default reads unset, so a host that never changed it takes yours silently.
 */
export function documentAdapter(store: "display" | "questions", doc: { read(): Promise<{ revision: string; values: Record<string, unknown> }>; write(revision: string, values: Record<string, unknown>): Promise<unknown> }, defaults: Record<string, unknown>): SyncAdapter {
  const fields = syncedFields(store);
  return {
    store, families: fields.map(f => fieldKey(store, f)),
    async read() {
      const { values } = await doc.read();
      return Object.fromEntries(fields.map(f => [fieldKey(store, f), isUnset(values[f], defaults[f]) ? undefined : values[f]]));
    },
    async write(values) {
      for (let attempt = 0; ; attempt++) {
        const now = await doc.read();
        const next: Record<string, unknown> = { ...now.values };
        for (const [k, v] of Object.entries(values)) { const f = parseKey(k)!.field; if (v === null || v === undefined) delete next[f]; else next[f] = v; }
        try { await doc.write(now.revision, next); return; } catch (error) { if (attempt >= 2) throw error; }
      }
    },
  };
}

/** Reads a map field as one key per entry (`store.field:<part>`), lower-casing repositories. */
const entries = (store: SettingStore, field: string, map: Record<string, unknown> | undefined, lower = true) =>
  Object.fromEntries(Object.entries(map ?? {}).map(([part, v]) => [fieldKey(store, field, lower ? part.toLowerCase() : part), v]));
/** Splits a write into plain fields and map entries. */
function byField(values: Record<string, unknown>): Map<string, { part: string | null; value: unknown }[]> {
  const out = new Map<string, { part: string | null; value: unknown }[]>();
  for (const [k, v] of Object.entries(values)) { const p = parseKey(k)!; out.set(p.field, [...out.get(p.field) ?? [], { part: p.part, value: v }]); }
  return out;
}

/** Projects on this host by repository (`owner/name`, lower-case) and back. */
export type ProjectRepos = () => Promise<{ repoOf: Map<string, string>; idsOf: Map<string, string[]> }>;

/** Settings → Following's own fields in `state.json`, and per-project tracking keyed by repository. */
export function followAdapter(store: { snapshot(): Promise<Record<string, any>>; mutate(work: (s: Record<string, any>) => void): Promise<unknown> }, projects: ProjectRepos, after?: () => void): SyncAdapter {
  const plain = ["enable_follow_every", "enable_auto_sends_default", "activeWindowDays", "maxAutoSends"] as const;
  return {
    store: "state", families: [...plain.map(f => fieldKey("state", f)), fieldKey("state", "projectDefaults")],
    async read() {
      const s = await store.snapshot(); const { repoOf } = await projects();
      const out: Record<string, unknown> = Object.fromEntries(plain.map(f => [fieldKey("state", f), s[f]]));
      for (const [pid, on] of Object.entries((s.projectDefaults ?? {}) as Record<string, boolean>)) { const repo = repoOf.get(pid); if (repo) out[fieldKey("state", "projectDefaults", repo)] ??= on; }
      return out;
    },
    async write(values) {
      const { idsOf } = await projects(); const refused: string[] = [];
      await store.mutate(s => {
        for (const [k, v] of Object.entries(values)) {
          const p = parseKey(k)!;
          if (p.field !== "projectDefaults") { if (v === null) delete s[p.field]; else s[p.field] = v; continue; }
          const ids = idsOf.get(p.part ?? "") ?? [];
          if (!ids.length) { refused.push(k); continue; }
          const map = { ...(s.projectDefaults ?? {}) } as Record<string, boolean>;
          for (const id of ids) { if (v === null) delete map[id]; else map[id] = v as boolean; }
          s.projectDefaults = map;
        }
      });
      after?.();
      return refused;
    },
  };
}

/** Settings → Agents (`agents.json`): each role's pick, Wait and Progress runs. */
export function agentsAdapter(store: { load(): Promise<{ file: { roles: Record<string, unknown>; enable_wait?: boolean; enable_outside_runs?: boolean } }>; save(role: never, entry: never): Promise<unknown>; setWait(on: boolean): Promise<unknown>; setOutsideRuns(on: boolean): Promise<unknown> }, after?: () => void): SyncAdapter {
  return {
    store: "agents", families: [fieldKey("agents", "roles"), fieldKey("agents", "enable_wait"), fieldKey("agents", "enable_outside_runs")],
    async read() {
      const { file } = await store.load();
      return { ...entries("agents", "roles", file.roles, false), [fieldKey("agents", "enable_wait")]: file.enable_wait === false ? false : undefined, [fieldKey("agents", "enable_outside_runs")]: file.enable_outside_runs === false ? false : undefined };
    },
    async write(values) {
      for (const [field, list] of byField(values)) for (const { part, value } of list) {
        if (field === "roles" && part) await store.save(part as never, (value ?? null) as never);
        if (field === "enable_wait") await store.setWait(value !== false);
        if (field === "enable_outside_runs") await store.setOutsideRuns(value !== false);
      }
      after?.();
    },
  };
}

/** A JSON store with `read` and `mutate` whose synced fields are plain values or per-repository maps. */
export function mapStoreAdapter<T extends Record<string, any>>(store: SettingStore, o: { read(): Promise<T>; mutate(fn: (file: T) => void): Promise<unknown>; defaults: Partial<Record<string, unknown>>; maps: readonly string[]; after?: () => void }): SyncAdapter {
  const fields = syncedFields(store);
  return {
    store, families: fields.map(f => fieldKey(store, f)),
    async read() {
      const file = await o.read();
      const out: Record<string, unknown> = {};
      for (const f of fields) {
        if (o.maps.includes(f)) Object.assign(out, entries(store, f, file[f]));
        else out[fieldKey(store, f)] = isUnset(file[f], o.defaults[f]) ? undefined : file[f];
      }
      return out;
    },
    async write(values) {
      await o.mutate(file => {
        const f = file as Record<string, any>;
        for (const [field, list] of byField(values)) for (const { part, value } of list) {
          if (part === null) { f[field] = value === null ? structuredClone(o.defaults[field]) : value; continue; }
          // An entry keyed by repository: replace the one whatever its case was saved in.
          const map = { ...(f[field] ?? {}) } as Record<string, unknown>;
          for (const k of Object.keys(map)) if (k.toLowerCase() === part) delete map[k];
          if (value !== null) map[part] = value;
          f[field] = map;
        }
      });
      o.after?.();
    },
  };
}

/**
 * Dispatch's settings in `dispatch.json`: its actions and the no-team rule are yours; team rules (team → project) and
 * bases (project → branch) are per project, keyed by repository. A rule or base for a repository this host has no
 * project for is left out here (it stays on the host that has one).
 */
export function dispatchAdapter(store: { read(): Promise<{ actions: unknown; noTeam: string; rules: Record<string, string>; bases: Record<string, string> }>; mutate(fn: (f: { actions: unknown; noTeam: string; rules: Record<string, string>; bases: Record<string, string> }) => void): Promise<unknown> }, projects: ProjectRepos): SyncAdapter {
  return {
    store: "dispatch", families: ["actions", "noTeam", "rules", "bases"].map(f => fieldKey("dispatch", f)),
    async read() {
      const f = await store.read(); const { repoOf } = await projects();
      const out: Record<string, unknown> = { [fieldKey("dispatch", "actions")]: f.actions ?? undefined, [fieldKey("dispatch", "noTeam")]: f.noTeam === "last" ? undefined : f.noTeam };
      for (const [team, pid] of Object.entries(f.rules)) { const repo = repoOf.get(pid); if (repo) out[fieldKey("dispatch", "rules", team)] = repo; }
      for (const [pid, base] of Object.entries(f.bases)) { const repo = repoOf.get(pid); if (repo) out[fieldKey("dispatch", "bases", repo)] ??= base; }
      return out;
    },
    async write(values) {
      const { idsOf } = await projects(); const refused: string[] = [];
      await store.mutate(f => {
        for (const [k, v] of Object.entries(values)) {
          const p = parseKey(k)!;
          if (p.field === "actions") f.actions = v ?? null;
          else if (p.field === "noTeam") f.noTeam = (v as string | null) ?? "last";
          else if (p.field === "rules" && p.part) {
            const rules = { ...f.rules };
            if (v === null) delete rules[p.part];
            else { const id = idsOf.get(String(v))?.[0]; if (!id) { refused.push(k); continue; } rules[p.part] = id; }
            f.rules = rules;
          } else if (p.field === "bases" && p.part) {
            const ids = idsOf.get(p.part) ?? [];
            if (!ids.length) { refused.push(k); continue; }
            const bases = { ...f.bases };
            for (const id of ids) { if (v === null) delete bases[id]; else bases[id] = v as string; }
            f.bases = bases;
          }
        }
      });
      return refused;
    },
  };
}

/** Updates' mode, channel and What's new: written through the updater, so a change re-decides what's waiting. */
export function updatesAdapter(o: { read(): Promise<Record<string, unknown>>; write(next: Record<string, unknown>): Promise<void>; set(change: Record<string, unknown>): Promise<void> }): SyncAdapter {
  const fields = syncedFields("updates");
  return {
    store: "updates", families: fields.map(f => fieldKey("updates", f)),
    async read() { const f = await o.read(); return Object.fromEntries(fields.map(k => [fieldKey("updates", k), f[k]])); },
    async write(values) {
      const set: Record<string, unknown> = {}; const reset: string[] = [];
      for (const [k, v] of Object.entries(values)) { const f = parseKey(k)!.field; if (v === null) reset.push(f); else set[f] = v; }
      if (reset.length) { const f = { ...await o.read() }; for (const k of reset) delete f[k]; await o.write(f); }
      if (Object.keys(set).length) await o.set(set);
    },
  };
}
