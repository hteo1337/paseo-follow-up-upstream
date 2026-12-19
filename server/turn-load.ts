import { LOAD, loadCounts, loadSource, type LoadCounts, type LoadSource } from "../shared/coordination";

/**
 * Each root agent's turn starts in the last hour, by source (docs/coordination.md section 3), fed by the inbox's turn-start
 * classification. In memory only: a worker restart starts the hour again. Work happens only when a turn starts or a
 * reader asks; nothing runs on the tick, and an agent whose hour emptied is dropped.
 */
export class TurnLoad {
  private turns = new Map<string, [number, LoadSource][]>();
  /** When each agent last got the advice line (at most once an hour). */
  private advised = new Map<string, number>();
  constructor(private now: () => number = Date.now) {}
  record(agentId: string, sender: string, at = this.now()): void {
    const list = this.prune(agentId, at) ?? [];
    list.push([at, loadSource(sender)]);
    if (list.length > LOAD.cap) list.splice(0, list.length - LOAD.cap);
    this.turns.set(agentId, list);
  }
  counts(agentId: string, now = this.now()): LoadCounts {
    return loadCounts(this.prune(agentId, now) ?? [], now);
  }
  /** The turn times the developer's phrase counts on the client's clock: agent-started and the rest, oldest first. */
  times(agentId: string, now = this.now()): { agents: number[]; other: number[] } | null {
    const list = this.prune(agentId, now);
    if (!list) return null;
    return { agents: list.filter(t => t[1] === "agents").map(t => t[0]), other: list.filter(t => t[1] !== "agents").map(t => t[0]) };
  }
  /** Whether the advice may go now (once an hour); marks it said. */
  advise(agentId: string, now = this.now()): boolean {
    const last = this.advised.get(agentId);
    if (last !== undefined && now - last < LOAD.windowMs) return false;
    this.advised.set(agentId, now);
    return true;
  }
  private prune(agentId: string, now: number): [number, LoadSource][] | null {
    const list = this.turns.get(agentId);
    if (!list) return null;
    let drop = 0;
    while (drop < list.length && now - list[drop][0] >= LOAD.windowMs) drop++;
    if (drop) list.splice(0, drop);
    if (!list.length) { this.turns.delete(agentId); this.advised.delete(agentId); return null; }
    return list;
  }
}
