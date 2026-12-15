/**
 * Invariant 489 (`rows-never-move-under-the-pointer`): a list the developer acts on never moves under their click.
 *
 * 2026-12-15, the developer: "I just loaded the page and clicked "merge" on a PR, but a milisecond before that the PRs
 * reordered or something and I merged the wrong PR". The Pull requests page drew the worker's last list at once
 * (`reading`), and the fresh search landed a moment later: each section re-sorted by update time and PRs moved between
 * sections, so the button under the pointer now belonged to another PR. Two rules, both pure here:
 *
 * - `steadySections`: while the pointer is over the list (`held` is the layout drawn when it arrived), incoming reads
 *   keep that layout: each row stays in its section and place, drawn with its newest data; a PR the read added waits,
 *   and one it dropped stays drawn as it was. `waiting` counts what the read would change, for a quiet "N updates"
 *   the developer can apply; the pointer leaving applies it.
 * - `movedRows` + `clickRefusal`: a row that took a new place (or a new primary action) within `MOVED_MS` before a
 *   press refuses that press, with a hint instead (Chrome's layout-shift click intervention idea). It covers what the
 *   hold can't: a touch screen, or a pointer that arrived just as the list changed.
 */
export type SteadyRow = { key: string };
export type SteadySection<R extends SteadyRow> = { id: string; rows: R[]; count: number };

/** A press this soon after its row moved landed on a row the developer may not have aimed at. */
export const MOVED_MS = 500;
/** What `clickRefusal` returns for a refused press; the hint's words are `prs.steady.movedHint`. */
export const MOVED_HINT = "moved";

/**
 * What to draw: `next` as it is when nothing holds the list, else `held`'s sections and rows in `held`'s order, each
 * section's name, fold and settings from `next` (the developer's own edits apply at once) and each row's data from
 * `next` wherever it is there now. `waiting`: the rows `next` adds, drops or moves.
 */
export function steadySections<R extends SteadyRow, S extends SteadySection<R>>(held: readonly S[] | null, next: readonly S[]): { sections: S[]; waiting: number } {
  if (!held) return { sections: [...next], waiting: 0 };
  const fresh = new Map<string, R>();
  for (const s of next) for (const r of s.rows) if (!fresh.has(r.key)) fresh.set(r.key, r);
  const nextById = new Map(next.map(s => [s.id, s]));
  const sections = held.map(h => {
    const now = nextById.get(h.id);
    const rows = h.rows.map(r => (now?.rows.find(x => x.key === r.key) ?? fresh.get(r.key) ?? r));
    return { ...(now ?? h), rows, count: rows.length } as S;
  });
  return { sections, waiting: layoutChanges(held, next) };
}

/** How many rows differ between two layouts: added, dropped, or in another section or place. */
export function layoutChanges(a: readonly SteadySection<SteadyRow>[], b: readonly SteadySection<SteadyRow>[]): number {
  const at = (ss: readonly SteadySection<SteadyRow>[]) => { const m = new Map<string, string>(); for (const s of ss) s.rows.forEach((r, i) => m.set(`${s.id}|${r.key}`, String(i))); return m; };
  const x = at(a); const y = at(b);
  const keys = new Set<string>();
  for (const [k, i] of x) if (y.get(k) !== i) keys.add(k.slice(k.indexOf("|") + 1));
  for (const [k, i] of y) if (x.get(k) !== i) keys.add(k.slice(k.indexOf("|") + 1));
  return keys.size;
}

/** Where each drawn row is: its section, its place in the page's order and what its button does. */
export type Placed = { key: string; section: string; action?: string | null };

/**
 * When each row last moved: `prev` is the last placing and its times, `drawn` what is drawn now. A row is moved when
 * it is new, its place in the page's order changed, it changed section, or its button now does something else.
 */
export function movedRows(prev: { placed: readonly Placed[]; at: ReadonlyMap<string, number> } | null, drawn: readonly Placed[], now: number): Map<string, number> {
  const at = new Map<string, number>();
  const before = new Map((prev?.placed ?? []).map((p, i) => [`${p.section}|${p.key}`, { i, action: p.action ?? null }]));
  drawn.forEach((p, i) => {
    const id = `${p.section}|${p.key}`;
    const was = before.get(id);
    const still = prev && was && was.i === i && was.action === (p.action ?? null);
    // The first placing isn't a move: nothing was under the pointer before it.
    at.set(id, still ? prev.at.get(id) ?? 0 : prev ? now : 0);
  });
  return at;
}

/**
 * Why a press on `key` is refused, or null to run it. `at`: `movedRows`' times (a PR drawn in two sections counts its
 * latest move). `downKey`: the row under the pointer at pointerdown, when it was read in the last second; a press
 * bound to another PR than that one never runs.
 */
export function clickRefusal(o: { key: string; at: ReadonlyMap<string, number>; now: number; downKey?: string | null }): typeof MOVED_HINT | null {
  if (o.downKey && o.downKey !== o.key) return MOVED_HINT;
  let moved = 0;
  for (const [id, t] of o.at) if (id.slice(id.indexOf("|") + 1) === o.key && t > moved) moved = t;
  return moved && o.now - moved < MOVED_MS ? MOVED_HINT : null;
}
