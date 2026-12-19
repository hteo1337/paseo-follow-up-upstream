import { useEffect, useState, useSyncExternalStore } from "react";
import { OWN_VERSION } from "../shared/own-version";
import type { HomeModel } from "../shared/home";
import { KEPT_SIDEBAR_MAX_WAIT_MS, keptModel, keptSidebar, keptSidebarSchema, sidebarModel } from "../shared/kept-sidebar";
import { recallLastKnown, registerLastKnown } from "./last-known";
import type { HomeSources } from "./home-data";

/**
 * a-phone-open-draws-the-last-sidebar (invariant 873): the sidebar view draws the rows it drew last time (shared/
 * kept-sidebar.ts) until the stores behind its live model have each heard from the worker, then swaps to the live
 * model in one render. The record is one more last-known store ("sidebar"), kept with the others when the client stops,
 * the page hides or the app goes to the background, and keyed by this copy's version.
 */
const NAME = "sidebar";
/** The newest model the view built from live data (never a kept one): what the next open draws. */
let built: HomeModel | null = null;

/** Registers the sidebar's record; call once per client (index.client.tsx), stop with the returned function. */
export function registerKeptSidebar(): () => void {
  return registerLastKnown(NAME, () => (built ? keptSidebar(built, OWN_VERSION) : null));
}
/** Tests: forget the built model (a new client). */
export function resetKeptSidebar(): void { built = null; }
/** The view drew `model` from live data. */
export function noteBuiltSidebar(model: HomeModel): void { built = model; }

/** Whether every store behind the live sidebar model has had the worker's (or Paseo's) first answer. */
export function storesFilled(sources: HomeSources): boolean {
  const s = sources as unknown as { live: { heard?: () => boolean }; inbox: { heard?: () => boolean }; paseo: { listed?: () => boolean } };
  // A merged fleet's sources (two hosts) don't carry these: they count as filled, as before this cache.
  return (s.live.heard?.() ?? true) && (s.inbox.heard?.() ?? true) && (s.paseo.listed?.() ?? true);
}

const subscribeAll = (sources: HomeSources) => (l: () => void) => {
  const offs = [sources.live.subscribe(l), sources.inbox.subscribe(l), sources.paseo.subscribe(l)];
  return () => { for (const off of offs) off(); };
};

/**
 * The model the sidebar draws, and whether it is the kept one. `liveModel` is the view's own (resorted) model; it is
 * noted for the next open once the stores are filled.
 */
export function useSidebarModel(sources: HomeSources, liveModel: HomeModel): { model: HomeModel; kept: boolean } {
  const [subscribe] = useState(() => subscribeAll(sources));
  const filled = useSyncExternalStore(subscribe, () => storesFilled(sources), () => storesFilled(sources));
  const [waitedOut, setWaitedOut] = useState(false);
  // Read once per mount, in the first render (web: localStorage, so the first frame draws it), or when the phone's
  // device document arrives (`late`). Dropped silently when it fails the check, is another version's, or the stores
  // filled first.
  const [read] = useState(() => {
    const box = { value: null as HomeModel | null, cancel: () => undefined as void, late: null as HomeModel | null, onLate: null as (() => void) | null };
    if (storesFilled(sources)) return box;
    const r = recallLastKnown(NAME, keptSidebarSchema(OWN_VERSION), v => { box.late = keptModel(v); box.onLate?.(); });
    box.value = keptModel(r.value); box.cancel = r.cancel;
    return box;
  });
  const [kept, setKept] = useState<HomeModel | null>(read.value);
  useEffect(() => {
    if (read.late) setKept(read.late);
    read.onLate = () => { if (read.late) setKept(read.late); };
    const timer = setTimeout(() => setWaitedOut(true), KEPT_SIDEBAR_MAX_WAIT_MS);
    return () => { read.cancel(); read.onLate = null; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { if (filled) noteBuiltSidebar(liveModel); }, [filled, liveModel]);
  return sidebarModel({ built: liveModel, kept, filled, waitedOut });
}
