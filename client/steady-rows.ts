import { useCallback, useMemo, useRef, useState } from "react";
import { gestureNow } from "./gesture-clock";
import { Platform } from "react-native";
import { clickRefusal, movedRows, steadySections, type Placed, type SteadyRow, type SteadySection } from "../shared/steady-rows";
import { hoverWithinProps } from "./hover-within";

/**
 * Invariant 489 on screen (`shared/steady-rows.ts` holds the rules): the list's layout is held while the pointer is
 * over it, and a press on a row that just moved, or on another PR than the one under the pointer at pointerdown, is
 * refused with a hint. `view`: what the developer chose to see (a focused section, the search, the repository); a
 * change there is theirs, so it takes the new layout at once.
 */
export function useSteadySections<R extends SteadyRow, S extends SteadySection<R>>(next: readonly S[], view: string, all: readonly { id: string; count: number }[] = next) {
  const [inside, setInside] = useState(false);
  const held = useRef<S[] | null>(null);
  // Every section's count when the hold began (the sections column and the count line hold with the cards).
  const counts = useRef<Map<string, number> | null>(null);
  const drawn = useRef<S[]>([]);
  const lastCounts = useRef<Map<string, number>>(new Map());
  const lastView = useRef(view);
  if (lastView.current !== view) { lastView.current = view; held.current = null; }
  if (!inside) held.current = null;
  else if (!held.current) { held.current = drawn.current.length ? drawn.current : [...next]; counts.current = lastCounts.current.size ? lastCounts.current : new Map(all.map(s => [s.id, s.count])); }
  if (!held.current) counts.current = null;
  const out = steadySections<R, S>(held.current, next);
  drawn.current = out.sections;
  lastCounts.current = counts.current ?? new Map(all.map(s => [s.id, s.count]));
  // Update now: the pill's press (the developer asks for the new order, so nothing they didn't aim at moves).
  const [, bump] = useState(0);
  const apply = useCallback(() => { held.current = null; counts.current = null; drawn.current = []; lastCounts.current = new Map(); bump(n => n + 1); }, []);
  // Pointer only: focus stays in the list after a click, and keys act on a PR by its key, never by where it is drawn.
  const props = useMemo(() => hoverWithinProps(setInside, () => undefined), []);
  return { sections: out.sections, waiting: out.waiting, counts: counts.current, apply, props };
}

/** A pointerdown older than this no longer says which row the press began on. */
const DOWN_MS = 1000;

/** The press guard: `placed` is every drawn row in the page's order; `guard(key, run)` runs `run` or shows `refuse`'s hint. */
export function useMoveGuard(placed: readonly Placed[], refuse: (why: string) => void) {
  const state = useRef<{ placed: readonly Placed[]; at: Map<string, number> } | null>(null);
  const sig = placed.map(p => `${p.section}|${p.key}|${p.action ?? ""}`).join("\n");
  const lastSig = useRef<string | null>(null);
  if (sig !== lastSig.current) { lastSig.current = sig; state.current = { placed: [...placed], at: movedRows(state.current, placed, gestureNow()) }; }
  const down = useRef<{ key: string | null; at: number }>({ key: null, at: 0 });
  const refuseRef = useRef(refuse); refuseRef.current = refuse;
  const guard = useCallback((key: string, run: () => void) => {
    const now = gestureNow();
    const why = clickRefusal({ key, at: state.current?.at ?? new Map(), now, downKey: now - down.current.at < DOWN_MS ? down.current.key : null });
    down.current = { key: null, at: 0 };
    if (why) { refuseRef.current(why); return; }
    run();
  }, []);
  // Web: which row the press began on, read from the DOM row under the pointer (`data-pr-key`), before any re-render.
  // A DOM capture listener on the list's own node, through its ref: react-native-web forwards only the props it knows
  // to the DOM, and dropped `onPointerDownCapture`, so this check never ran (2026-12-16, downKey always null).
  const props = useMemo(() => Platform.OS !== "web" ? {} : { ref: pointerDownRef(key => { down.current = { key, at: gestureNow() }; }) }, []);
  return { guard, props };
}

type DomTarget = { closest?(s: string): { getAttribute(n: string): string | null } | null };
type DomNode = { addEventListener(t: string, f: (e: { target?: unknown }) => void, capture: boolean): void; removeEventListener(t: string, f: (e: { target?: unknown }) => void, capture: boolean): void };

/**
 * A ref that listens for pointerdown in the capture phase on its node and reports the `data-pr-key` of the row under
 * the pointer (null off a row). Detaches when the node goes. Exported for tests/steady-rows.test.ts.
 */
export function pointerDownRef(report: (key: string | null) => void): (node: unknown) => void {
  let attached: DomNode | null = null;
  const on = (e: { target?: unknown }) => report((e.target as DomTarget | undefined)?.closest?.("[data-pr-key]")?.getAttribute("data-pr-key") ?? null);
  return node => {
    if (attached) { attached.removeEventListener("pointerdown", on, true); attached = null; }
    const n = node as Partial<DomNode> | null;
    if (n && typeof n.addEventListener === "function") { (n as DomNode).addEventListener("pointerdown", on, true); attached = n as DomNode; }
  };
}
