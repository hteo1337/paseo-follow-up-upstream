// live-inside-lifts-the-mute (invariant 920): an area drawn muted (an Off feature's settings, still editable) shows at
// full strength while anything inside it is live, so a live control never looks disabled. A control raises it with
// useLiveInside(live) (the dictation bar does while it shows); a focused field counts too (the area hears focus).
// Kept apart from features.tsx so any control can raise it without importing the settings.
import { createContext, useCallback, useContext, useEffect, useState } from "react";

/** Set by a muted area: a control inside calls it with +1 when it turns live and -1 when it ends. */
export const LiveInside = createContext<((delta: 1 | -1) => void) | null>(null);

/** For a control: while `live`, the muted area around it (if any) shows at full strength. */
export function useLiveInside(live: boolean) {
  const raise = useContext(LiveInside);
  useEffect(() => {
    if (!live || !raise) return;
    raise(1);
    return () => raise(-1);
  }, [live, raise]);
}

/** For a muted area: how many controls inside are live, and the setter to provide as LiveInside. */
export function useLiveCount(): { live: boolean; raise: (delta: 1 | -1) => void } {
  const [count, setCount] = useState(0);
  const raise = useCallback((delta: 1 | -1) => setCount(n => Math.max(0, n + delta)), []);
  return { live: count > 0, raise };
}
