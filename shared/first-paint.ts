/**
 * a-phone-open-paints-first (invariant 885): the first frame after Follow-up loads is one long task on a
 * phone (decode, compile, start, render), so it carries only what that frame shows. Profiled at 4x CPU on about 170
 * workspaces: the list's first commit drew 30 rows where a phone screen shows about five, and a
 * timezone report the frame never reads (~40 ms) ran inside it.
 */

/**
 * Rows the list draws in its first commit. A phone shows about five rows (a sidebar row is ~90 px of a ~900 px screen,
 * under the header and filter), so twelve covers the screen with room to scroll; the rest come in the list's next
 * batches, below the fold. A pointer layout is denser and taller and keeps 30.
 */
export const FIRST_DRAW_ROWS = { touch: 12, pointer: 30 } as const;
export function firstDrawRows(touch: boolean): number { return touch ? FIRST_DRAW_ROWS.touch : FIRST_DRAW_ROWS.pointer; }

type Frames = { requestAnimationFrame?(f: () => void): number; cancelAnimationFrame?(id: number): void; setTimeout(f: () => void, ms: number): unknown; clearTimeout(id: unknown): void };

/**
 * Runs `fn` once the next frame has painted: a frame callback, then a task after it (the frame callback alone runs
 * before that frame's paint). Without frames (a test, a worker) it is the next task. Returns a cancel.
 */
export function afterFirstPaint(fn: () => void, g: Frames = globalThis as unknown as Frames): () => void {
  let frame: number | null = null; let timer: unknown = null; let done = false;
  const run = () => { timer = g.setTimeout(() => { timer = null; if (!done) { done = true; fn(); } }, 0); };
  if (typeof g.requestAnimationFrame === "function") frame = g.requestAnimationFrame(() => { frame = null; run(); });
  else run();
  return () => { done = true; if (frame !== null) g.cancelAnimationFrame?.(frame); if (timer !== null) g.clearTimeout(timer); };
}
