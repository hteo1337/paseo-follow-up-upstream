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
 * `next` wherever it is there now. `waiting`: the PRs `next` adds, drops or moves (`layoutChanges`).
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

/**
 * How many PRs a read changed in the layout: each PR added to or dropped from a section, or moved among the rows it
 * shares with the other layout. A row that only slid down because another landed above it is not a change: the pill
 * counts what the developer would see happen to a PR (2026-12-15: one approval and one re-sort read "8 updates").
 * Per section, the rows both layouts hold that keep their order are the longest run in order; every other one moved.
 */
export function layoutChanges(a: readonly SteadySection<SteadyRow>[], b: readonly SteadySection<SteadyRow>[]): number {
  const changed = new Set<string>();
  const ids = new Set([...a.map(s => s.id), ...b.map(s => s.id)]);
  for (const id of ids) {
    const x = a.find(s => s.id === id)?.rows.map(r => r.key) ?? [];
    const y = b.find(s => s.id === id)?.rows.map(r => r.key) ?? [];
    const inY = new Map(y.map((k, i) => [k, i]));
    const inX = new Set(x);
    for (const k of x) if (!inY.has(k)) changed.add(k);
    for (const k of y) if (!inX.has(k)) changed.add(k);
    const shared = x.filter(k => inY.has(k));
    const kept = inOrder(shared.map(k => inY.get(k)!));
    shared.forEach((k, i) => { if (!kept.has(i)) changed.add(k); });
  }
  return changed.size;
}

/** The indexes of one longest increasing run in `xs` (patience sort): the rows that kept their order. */
function inOrder(xs: readonly number[]): Set<number> {
  const tails: number[] = []; const prev = new Array<number>(xs.length).fill(-1);
  xs.forEach((v, i) => {
    let lo = 0, hi = tails.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (xs[tails[mid]!]! < v) lo = mid + 1; else hi = mid; }
    if (lo > 0) prev[i] = tails[lo - 1]!;
    tails[lo] = i;
  });
  const out = new Set<number>();
  for (let i = tails.length ? tails[tails.length - 1]! : -1; i >= 0; i = prev[i]!) out.add(i);
  return out;
}

/**
 * The counts every section shows (the sections column, the narrow count line) while the list is held: as they were when
 * the hold began, so a count never says 5 beside a card holding 4. `held` null: the live counts.
 */
export function heldCounts<S extends { id: string; count: number }>(all: readonly S[], held: ReadonlyMap<string, number> | null): S[] {
  if (!held) return [...all];
  return all.map(s => held.has(s.id) && held.get(s.id) !== s.count ? { ...s, count: held.get(s.id)! } : s);
}

/**
 * A merge the forge never confirmed: its reason always ends with what to do (`advice`, "Check the PR before trying
 * again."), said once. The line is drawn whole, never cut, so that advice is never what gets cut.
 */
export function unconfirmedReason(reason: string | undefined, advice: string): string {
  const r = (reason ?? "").trim();
  if (!r) return advice;
  if (r.toLowerCase().includes(advice.toLowerCase().replace(/\.$/, ""))) return r;
  return `${r.replace(/[.\s]*$/, "")}. ${advice}`;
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
