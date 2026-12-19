import { useCallback, useRef, useState } from "react";
import { steadyStart, steadyWidth } from "../shared/steady-width";

/**
 * A measured width for a layout that picks its shape by it, kept from ping-ponging through a scrollbar
 * (shared/steady-width.ts, invariant 834). `push` takes every measurement; `width` is what to lay out at.
 */
export function useSteadyWidth(initial = 0): [number, (next: number) => void] {
  const m = useRef(steadyStart(initial));
  const [width, setWidth] = useState(initial);
  const push = useCallback((next: number) => {
    const n = steadyWidth(m.current, Math.round(next), Date.now());
    if (n === m.current) return;
    m.current = n; setWidth(n.width);
  }, []);
  return [width, push];
}
