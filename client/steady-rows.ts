import { useCallback, useMemo, useRef, useState } from "react";
import { Platform } from "react-native";
import { clickRefusal, movedRows, steadySections, type Placed, type SteadyRow, type SteadySection } from "../shared/steady-rows";
import { hoverWithinProps } from "./hover-within";

/**
 * Invariant 489 on screen (`shared/steady-rows.ts` holds the rules): the list's layout is held while the pointer is
 * over it, and a press on a row that just moved, or on another PR than the one under the pointer at pointerdown, is
 * refused with a hint. `view`: what the developer chose to see (a focused section, the search, the repository); a
 * change there is theirs, so it takes the new layout at once.
 */
export function useSteadySections<R extends SteadyRow, S extends SteadySection<R>>(next: readonly S[], view: string) {
  const [inside, setInside] = useState(false);
  const held = useRef<S[] | null>(null);
  const drawn = useRef<S[]>([]);
  const lastView = useRef(view);
  if (lastView.current !== view) { lastView.current = view; held.current = null; }
  if (!inside) held.current = null;
  else if (!held.current) held.current = drawn.current.length ? drawn.current : [...next];
  const out = steadySections<R, S>(held.current, next);
  drawn.current = out.sections;
  // Update now: the pill's press (the developer asks for the new order, so nothing they didn't aim at moves).
  const [, bump] = useState(0);
  const apply = useCallback(() => { held.current = null; drawn.current = []; bump(n => n + 1); }, []);
  // Pointer only: focus stays in the list after a click, and keys act on a PR by its key, never by where it is drawn.
  const props = useMemo(() => hoverWithinProps(setInside, () => undefined), []);
  return { sections: out.sections, waiting: out.waiting, apply, props };
}

/** A pointerdown older than this no longer says which row the press began on. */
const DOWN_MS = 1000;

/** The press guard: `placed` is every drawn row in the page's order; `guard(key, run)` runs `run` or shows `refuse`'s hint. */
export function useMoveGuard(placed: readonly Placed[], refuse: (why: string) => void) {
  const state = useRef<{ placed: readonly Placed[]; at: Map<string, number> } | null>(null);
  const sig = placed.map(p => `${p.section}|${p.key}|${p.action ?? ""}`).join("\n");
  const lastSig = useRef<string | null>(null);
  if (sig !== lastSig.current) { lastSig.current = sig; state.current = { placed: [...placed], at: movedRows(state.current, placed, Date.now()) }; }
  const down = useRef<{ key: string | null; at: number }>({ key: null, at: 0 });
  const refuseRef = useRef(refuse); refuseRef.current = refuse;
  const guard = useCallback((key: string, run: () => void) => {
    const now = Date.now();
    const why = clickRefusal({ key, at: state.current?.at ?? new Map(), now, downKey: now - down.current.at < DOWN_MS ? down.current.key : null });
    down.current = { key: null, at: 0 };
    if (why) { refuseRef.current(why); return; }
    run();
  }, []);
  // Web: which row the press began on, read from the DOM row under the pointer (`data-pr-key`), before any re-render.
  const props = useMemo(() => Platform.OS !== "web" ? {} : {
    onPointerDownCapture: (e: { target?: unknown }) => {
      const el = e.target as { closest?(s: string): { getAttribute(n: string): string | null } | null } | undefined;
      down.current = { key: el?.closest?.("[data-pr-key]")?.getAttribute("data-pr-key") ?? null, at: Date.now() };
    },
  }, []);
  return { guard, props };
}
