import { cacheAge } from "../shared/cache-age";

/**
 * How long the worker trusts Paseo's plugin list: an idle worker reads it at most once per this window, whatever the
 * number of readers (idle-daemon-reads-are-shared).
 */
export const PLUGIN_LIST_TTL_MS = 300_000;
/** A row of Paseo's plugin list; each reader narrows it to the fields it reads. */
export type DaemonPluginRow = { id: string; enabled?: boolean; status?: string; [key: string]: unknown };

/**
 * The worker's one read of Paseo's plugin list (plugin.list), shared by every reader: the Progress owner check
 * (server/outside-runs), Send to Paseo's setup card, Follow-up's own install row. One cached read with a TTL, and
 * concurrent readers join the read in flight.
 * 2026-12-15: four callers read the list on their own; the owner check alone sent ~1 request a minute, so the idle worker
 * sat at the 2 requests/min budget's edge and CI failed by chance (2.4).
 */
export class PluginList<Row> {
  /** Requests sent, for tests and the scale check. */
  requests = 0;
  private cached: { at: number; startedAt: number; rows: readonly Row[] | null } | null = null;
  private reading: Promise<readonly Row[] | null> | null = null;
  constructor(private fetch: () => Promise<readonly Row[] | null>, private now = Date.now, readonly ttlMs = PLUGIN_LIST_TTL_MS) {}

  /**
   * The list, from the cache while it's younger than `maxAgeMs` (default the TTL). `fresh` reads it again (Check
   * again, an install's read-back). A failed read isn't cached: it rejects, and the next reader tries again.
   */
  read(o: { fresh?: boolean; maxAgeMs?: number } = {}): Promise<readonly Row[] | null> {
    const c = this.cached;
    if (!o.fresh && c && cacheAge(this.now(), c.at) < Math.min(o.maxAgeMs ?? this.ttlMs, this.ttlMs)) return Promise.resolve(c.rows);
    if (this.reading && !o.fresh) return this.reading;
    this.requests++;
    const startedAt = this.now();
    // A read started earlier that lands later never replaces a newer one's rows.
    const reading = this.fetch().then(rows => { if (!this.cached || this.cached.startedAt <= startedAt) this.cached = { at: this.now(), startedAt, rows }; return rows; })
      .finally(() => { if (this.reading === reading) this.reading = null; });
    this.reading = reading;
    return reading;
  }

  /** Something changed the list (an install, a remove): the next read goes to Paseo. */
  invalidate(): void { this.cached = null; }
}
