/** Pure geometry for ResizableSplit (client/split.tsx), kept here so tests run without React Native. */

/**
 * The side pane's narrowest and widest width in px for a split `total` wide: at least `minSide`, leaving the main side
 * at least `minMain`. A split too narrow for both minimums shares the shortfall in proportion to them, so neither side
 * collapses to make room for the other (and the divider has nowhere to go).
 */
export function paneBounds(total: number, minSide: number, minMain: number): [number, number] {
  if (total >= minSide + minMain) return [minSide, total - minMain];
  const fit = Math.round(total * minSide / (minSide + minMain));
  return [fit, fit];
}

/** The side pane's width in px for a fraction of `total`, inside paneBounds. */
export function sideWidth(fraction: number, total: number, minSide: number, minMain: number): number {
  const [lo, hi] = paneBounds(total, minSide, minMain);
  return Math.round(Math.min(hi, Math.max(lo, fraction * total)));
}

/** The fraction a side width is of `total`, kept inside the setting's range and rounded to 0.001. */
export function toFraction(width: number, total: number, [lo, hi]: [number, number]): number {
  if (!total) return lo;
  return Math.round(Math.min(hi, Math.max(lo, width / total)) * 1000) / 1000;
}

/**
 * A side pane's default share of a split `total` wide that wants `want` px (the Pull requests pane's facts column):
 * as close to `want` as the main side's `keep` allows, inside `[lo, hi]`. Continuous in `total` (invariant 423,
 * `a-default-split-follows-its-width`): a few px of window never move the pane by a hundred.
 */
export function wideSideFraction(total: number, want: number, keep: number, [lo, hi]: [number, number]): number {
  if (total <= 0) return lo;
  return Math.min(hi, Math.max(lo, Math.min(want, total - keep) / total));
}

/**
 * The Pull requests pane's default (invariant 423): half the page, the developer's design rule ("default half the
 * window"), growing to the wide pane (`want`: its facts column, the page's WIDE_PANE plus its border) only while the
 * list keeps `keep` px, enough for its titles and row facts; at most 0.7. Pane px at a 1440, 1920 and 2560 window's
 * page area (1120, 1600, 2240): 560, 800, 1120; between ~1282 and ~1444 it is the wide pane's 722.
 */
export const PR_PANE = { want: 722, keep: 560, range: [0.5, 0.7] as [number, number] } as const;
export const prPaneFraction = (total: number): number => wideSideFraction(total, PR_PANE.want, PR_PANE.keep, PR_PANE.range);
