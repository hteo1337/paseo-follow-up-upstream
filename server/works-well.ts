import { WORKS_WELL, recommendedById, worksWellState, type Recommended, type WorksWellView } from "../shared/works-well";
import type { PluginRow } from "../shared/send-to-paseo";
import { cacheAge } from "../shared/cache-age";

/**
 * Works well with (`works-well-with-is-optional`, shared/works-well.ts): which recommended plugins Paseo has, and the
 * one-click Install. Reads the worker's shared plugin list (server/plugin-list.ts) only when setup's step, Settings or an
 * agent asks, never on a timer, and answers within REPLY_MS from a short cache. Install is Paseo's own plugin install
 * (what `paseo plugin install` runs), the same path Send to Paseo's Install takes.
 */

export const CACHE_MS = 10_000;
/** rpc-ack: a read that takes longer answers with what it knew (or unknown) and fills the cache when it lands. */
export const REPLY_MS = 300;

export type WorksWellDeps = {
  /** Paseo's plugin list; `fresh` goes to Paseo. Throws when the daemon can't be reached; null when it can't list. */
  listPlugins(fresh?: boolean): Promise<readonly PluginRow[] | null>;
  /** Installs a plugin source through Paseo, or null when this daemon can't. */
  install: ((source: string) => Promise<void>) | null;
  now?: () => number;
  log?: (line: string) => void;
};

type Rows = readonly PluginRow[] | null;

export class WorksWell {
  private cached: { at: number; rows: Rows } | null = null;
  /** The read in flight: the install generation it started in, and whether it went to Paseo. */
  private reading: { gen: number; fresh: boolean; rows: Promise<Rows> } | null = null;
  private installing = new Map<string, Promise<void>>();
  /** Install reserved per plugin from its fresh absence check on, so a second click joins it (never a second install). */
  private checking = new Map<string, Promise<"unknown" | "present" | "started">>();
  private errors: Record<string, string> = {};
  /** An install finished: the next read goes to Paseo, not the shared list's cache. */
  private changed = false;
  /** Bumps when an install finishes: a read that started before it never clears `changed` or fills the cache. */
  private gen = 0;
  constructor(private deps: WorksWellDeps) {}
  private now() { return (this.deps.now ?? Date.now)(); }

  private build(rows: Rows): WorksWellView {
    return worksWellState({ rows, installing: new Set([...this.installing.keys(), ...this.checking.keys()]), errors: this.errors, canInstall: !!this.deps.install, now: this.now() });
  }

  private read(fresh: boolean): Promise<Rows> {
    const want = fresh || this.changed;
    const current = this.reading;
    if (current && current.gen === this.gen && (current.fresh || !want)) return current.rows;
    const gen = this.gen;
    const rows: Promise<Rows> = this.deps.listPlugins(want)
      .then(r => { if (gen === this.gen) this.changed = false; return r; }, () => null)
      .then(r => { if (gen === this.gen) this.cached = { at: this.now(), rows: r }; return r; })
      .finally(() => { if (this.reading?.rows === rows) this.reading = null; });
    this.reading = { gen, fresh: want, rows };
    return rows;
  }

  /** A fresh read from Paseo that completed after the last install finished (Install's absence check). */
  private async freshRows(): Promise<Rows> {
    for (;;) { const gen = this.gen; const rows = await this.read(true); if (gen === this.gen) return rows; }
  }

  private late<T>(work: Promise<T>): Promise<T | "late"> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<"late">(resolve => { timer = setTimeout(() => resolve("late"), REPLY_MS); });
    return Promise.race([work, late]).finally(() => clearTimeout(timer));
  }

  /** The view; `fresh` skips the cache (Check again). */
  async view(fresh = false): Promise<WorksWellView> {
    if (!fresh && !this.changed && this.cached && cacheAge(this.now(), this.cached.at) < CACHE_MS) return this.build(this.cached.rows);
    const gen = this.gen;
    const rows = await this.late(this.read(fresh));
    // An install finished while this read ran: its rows are from before it, so read again.
    if (rows !== "late" && gen !== this.gen) return this.view(fresh);
    return this.build(rows === "late" ? this.cached?.rows ?? null : rows);
  }

  /**
   * One-click Install of a recommended plugin: only when a fresh, completed read of Paseo's list says it is absent
   * (never the cache a slow read falls back to). Answers within REPLY_MS with `installing` while the check or install
   * runs; the card's next read shows the result. A second click while one runs joins it. Fails when the list can't be
   * read, so an Approve stays to retry.
   */
  async install(pluginId: string): Promise<WorksWellView> {
    const plugin = recommendedById(pluginId);
    if (!plugin) throw new Error(`${pluginId} isn't one Follow-up recommends. Recommended: ${WORKS_WELL.map(p => p.id).join(", ")}.`);
    const install = this.deps.install;
    if (!install) throw new Error(`This Paseo can't install plugins for Follow-up. Run ${plugin.command} on the computer running Paseo.`);
    if (!this.installing.has(plugin.id)) {
      const check = this.checking.get(plugin.id) ?? this.check(plugin, install);
      if (await this.late(check) === "unknown") throw new Error(`Follow-up couldn't read Paseo's plugin list, so it can't tell whether ${plugin.name} is installed. Try again, or run ${plugin.command} on the computer running Paseo.`);
    }
    return this.build(this.cached?.rows ?? null);
  }

  private check(plugin: Recommended, install: (source: string) => Promise<void>): Promise<"unknown" | "present" | "started"> {
    const check = this.freshRows().then(rows => {
      if (!rows) { this.deps.log?.(`works-well: install of ${plugin.id} skipped: Paseo's plugin list couldn't be read`); return "unknown" as const; }
      if (rows.some(r => r.id === plugin.id)) return "present" as const;
      delete this.errors[plugin.id];
      this.installing.set(plugin.id, install(plugin.source).then(
        () => {
          this.deps.log?.(`works-well: installed ${plugin.id}`);
          // What Paseo now has, until the next read (which goes to Paseo) says it: a slow read's fallback reads Installed.
          if (this.cached?.rows) this.cached = { ...this.cached, rows: [...this.cached.rows, { id: plugin.id }] };
        },
        (e: unknown) => { this.errors[plugin.id] = String((e as Error)?.message ?? e).slice(0, 200); this.deps.log?.(`works-well: install of ${plugin.id} failed: ${this.errors[plugin.id]}`); },
      ).finally(() => { this.installing.delete(plugin.id); this.changed = true; this.gen += 1; }));
      return "started" as const;
    }).finally(() => { this.checking.delete(plugin.id); });
    this.checking.set(plugin.id, check);
    return check;
  }

  /** Settles every running check and install (tests). */
  async settled(): Promise<void> {
    await Promise.all(this.checking.values());
    await Promise.all(this.installing.values());
  }
}
