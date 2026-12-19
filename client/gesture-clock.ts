/**
 * The clock for gesture windows (invariant 883, `a-gesture-window-times-with-a-monotonic-clock`): "pressed within
 * 700 ms", "moved under the pointer within 500 ms". `performance.now()` only moves forward at real speed, so a window
 * always ends. `Date.now()` is the wall clock: a sync step or a frozen test clock (Playwright's `setFixedTime`) stops
 * or rewinds it, and a "just happened" window then never ends. 2026-12-16: under the harness's fixed clock every row
 * button on the Pull requests page was refused for good ("The list just changed under the pointer").
 */
export function gestureNow(): number {
  const p = (globalThis as { performance?: { now?: () => number } }).performance;
  return typeof p?.now === "function" ? p.now() : Date.now();
}
