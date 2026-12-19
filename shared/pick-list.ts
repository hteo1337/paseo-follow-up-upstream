/**
 * Type-to-filter for a long pick list (invariant 866, `a-long-list-is-searchable`): the Pull requests page's repository
 * menu and Dispatch's pickers (`RepoMenu`, `Choices`). Pure: which rows a query shows and what a key does.
 */
import { moveFocus } from "./row-menu";

/** A list longer than this gets a search field at its top. */
export const SEARCH_ABOVE = 8;

export const showsSearch = (count: number): boolean => count > SEARCH_ABOVE;

/** Case-insensitive substring on the row's words, so "acme" finds the owner and "web" the repository name. */
export function matches(label: string, query: string): boolean {
  const q = query.trim().toLowerCase();
  return !q || label.toLowerCase().includes(q);
}

/**
 * The rows a query shows, in their order. A `pinned` row (All repositories) always shows, so it stays first and the way
 * back to everything is never filtered away.
 */
export function filterPicks<T extends { label: string; pinned?: boolean }>(rows: readonly T[], query: string): T[] {
  return rows.filter(r => r.pinned || matches(r.label, query));
}

/**
 * Where the highlight starts for the shown rows: with a query, the first match that isn't pinned (so typing then Enter
 * picks what was typed for), or none when nothing matches, so Enter under "Nothing matches" never picks All
 * repositories (the arrows still reach it); without a query, the current row, or the top.
 */
export function startAt(rows: readonly { pinned?: boolean; on?: boolean }[], query: string): number {
  if (!rows.length) return -1;
  if (query.trim()) return rows.findIndex(r => !r.pinned);
  const on = rows.findIndex(r => r.on);
  return on < 0 ? 0 : on;
}

export type PickKeyResult = { active: number; query: string; act: "pick" | "close" | null };

/**
 * One key in an open pick list. The arrows, Home and End move the highlight (wrapping); Enter picks the highlighted
 * row; Escape clears a query first, then closes; Tab closes. Other keys change nothing here (typing goes to the field).
 */
export function pickKey(key: string, s: { active: number; query: string; count: number }): PickKeyResult {
  const same = { active: s.active, query: s.query, act: null };
  if (key === "Escape") return s.query ? { active: s.active, query: "", act: null } : { ...same, act: "close" };
  if (key === "Tab") return { ...same, act: "close" };
  if (key === "Enter") return s.active >= 0 && s.active < s.count ? { ...same, act: "pick" } : same;
  if (["ArrowDown", "ArrowUp", "Home", "End"].includes(key)) return { ...same, active: moveFocus(s.active, s.count, key) };
  return same;
}

/** The search field carries `data-pick-search` (web), so a surface's own key listener (Dispatch's) leaves its keys to it. */
export const PICK_SEARCH_MARK = { dataSet: { pickSearch: "1" } } as const;
export const inPickSearch = (t: { getAttribute?(name: string): string | null } | null | undefined): boolean =>
  t?.getAttribute?.("data-pick-search") === "1";
