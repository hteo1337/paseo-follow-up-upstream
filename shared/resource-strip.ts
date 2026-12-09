import { LINKED_KINDS, type LinkedKind } from "./linked";

/**
 * The resources strip (invariant 349): the old view's references line, everywhere the new view shows resources. The
 * spec as its own "Spec ↗" chip, then one chip per source kind (its mark and its count) in LINKED_KINDS order, on one
 * line. Kinds that don't fit fold into one "+N" chip (N items) that opens the Resources section. A kind with one item
 * opens it; with more, a short list of them.
 *
 * Widths are the chips' own (client/linked.tsx LinkedChip anatomy and client/spec.tsx SpecChip): padding, a 14 px mark,
 * a gap and tabular digits, plus the row's gap. Estimated here, so the fold is a pure rule the tests can hold.
 */
export type StripItem = { key: string; kind: LinkedKind; spec?: boolean };
export type StripKind<T extends StripItem> = { kind: LinkedKind; items: T[] };
export type Strip<T extends StripItem> = { spec: T | null; kinds: StripKind<T>[]; folded: StripKind<T>[]; more: number };

export const STRIP_GAP = 6;
const DIGIT = 7;
/** Spec ↗ and an empty kind chip ("+" for the fold), by size. */
const SIZES = { desktop: { spec: 80, kind: 38, plus: 32 }, phone: { spec: 96, kind: 44, plus: 38 } } as const;

export const stripChipWidth = (count: number, phone: boolean) => (phone ? SIZES.phone : SIZES.desktop).kind + DIGIT * String(count).length;
const plusWidth = (count: number, phone: boolean) => (phone ? SIZES.phone : SIZES.desktop).plus + DIGIT * String(count).length;
export const stripSpecWidth = (phone: boolean) => (phone ? SIZES.phone : SIZES.desktop).spec;

/** The strip for `items` (pinned and found, open ones), fitted to `width` px; `null` width: not measured yet, every kind. */
export function resourceStrip<T extends StripItem>(items: readonly T[], width: number | null, o: { phone?: boolean; spec?: boolean } = {}): Strip<T> {
  const phone = !!o.phone;
  const spec = items.find(i => i.spec) ?? null;
  // A kind the strip has no mark for counts as a link, never dropped.
  const kindOf = (i: T): LinkedKind => (LINKED_KINDS as readonly string[]).includes(i.kind) ? i.kind : "link";
  const all = LINKED_KINDS.map(kind => ({ kind, items: items.filter(i => !i.spec && kindOf(i) === kind) })).filter(k => k.items.length);
  if (width == null) return { spec, kinds: all, folded: [], more: 0 };
  const hasSpec = !!spec || !!o.spec;
  let used = hasSpec ? stripSpecWidth(phone) : 0;
  const kinds: StripKind<T>[] = [];
  for (let j = 0; j < all.length; j++) {
    const k = all[j]!;
    const w = (used ? STRIP_GAP : 0) + stripChipWidth(k.items.length, phone);
    const rest = all.slice(j + 1).reduce((n, x) => n + x.items.length, 0);
    const plus = rest ? STRIP_GAP + plusWidth(rest, phone) : 0;
    if (used + w + plus > width) break;
    kinds.push(k); used += w;
  }
  const folded = all.slice(kinds.length);
  return { spec, kinds, folded, more: folded.reduce((n, k) => n + k.items.length, 0) };
}

/** The strip's estimated width: what the tests hold to the row's width. */
export function stripWidth<T extends StripItem>(s: Strip<T>, phone: boolean, spec = !!s.spec): number {
  const parts = [...(spec ? [stripSpecWidth(phone)] : []), ...s.kinds.map(k => stripChipWidth(k.items.length, phone)), ...(s.more ? [plusWidth(s.more, phone)] : [])];
  return parts.reduce((n, w) => n + w, 0) + STRIP_GAP * Math.max(0, parts.length - 1);
}
