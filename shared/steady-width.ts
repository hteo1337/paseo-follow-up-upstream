/**
 * A measured width that can't ping-pong (a-scrollbar-never-flips-a-layout, invariant 834). A layout that picks its
 * shape by its own width (a card's image grid, the reader's card-and-context row, the overview's columns) can feed back
 * through a scrollbar it doesn't own: the wider shape overflows, a bar appears and narrows it, the narrower shape fits,
 * the bar goes and widens it, and so on several times a second. A width that comes straight back (within `FLIP.ms`)
 * to the one it just left, by no more than a scrollbar (`FLIP.px`), keeps the narrower of the two: a layout for the
 * narrower width fits either way, so the loop stops after one turn. Any other change (a divider dragged, a window
 * resized, a panel opened) is taken as it comes.
 */
export const FLIP = { px: 24, ms: 1_500 } as const;

export type SteadyWidth = {
  /** The width to lay out at. */
  width: number;
  /** The last width measured, and the one before it. */
  last: number; prev: number;
  /** When the last measured width came in. */
  at: number;
};

export const steadyStart = (width = 0): SteadyWidth => ({ width, last: width, prev: width, at: -Infinity });

/** The next state for a measured width `next` at time `now` (ms). Returns `m` itself when nothing changed. */
export function steadyWidth(m: SteadyWidth, next: number, now: number): SteadyWidth {
  if (!(next > 0) || next === m.last) return m;
  const flipBack = m.prev > 0 && Math.abs(next - m.prev) <= 1 && Math.abs(next - m.last) <= FLIP.px && now - m.at <= FLIP.ms;
  return { width: flipBack ? Math.min(next, m.width) : next, last: next, prev: m.last, at: now };
}
