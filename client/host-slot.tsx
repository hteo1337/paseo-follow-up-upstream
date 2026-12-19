import { useEffect, useRef, useState, useSyncExternalStore, type ReactElement } from "react";
import { Platform, View } from "react-native";
import { surfaceVisible } from "../shared/list-keys";

/**
 * One request shown by one of several mounted hosts (new-opens-where-you-are): New, Report an issue and Rename title
 * with AI. A dialog asks to open; every Follow-up surface that can draw it mounts a host; the host on screen shows it.
 * Paseo keeps a screen mounted behind another (Home opened again, a chat in front) as display:none, so "the first
 * mounted host" can be one the developer can't see: 2026-11-23 on Paseo 0.17.1, New landed on Home and nothing opened,
 * because the dialog was drawn in a Home hidden behind the one on screen.
 */

/**
 * Which host shows the request. The one showing it keeps it while it's on screen (a second host mounting never moves
 * an open dialog and what was typed in it); otherwise the most recently mounted host that's on screen. A hidden host
 * never does: null, and the request waits for one.
 */
export function pickHost(list: readonly { id: number; visible: boolean }[], keep: number | null): number | null {
  if (keep !== null && list.some(h => h.id === keep && h.visible)) return keep;
  for (let i = list.length - 1; i >= 0; i--) if (list[i].visible) return list[i].id;
  return null;
}

/**
 * Whether a host's probe is on screen. Web: laid out and the page visible (`surfaceVisible`). Native has no DOM and
 * keeps no hidden screen to draw in, so a mounted host is on screen. No probe yet on web: not on screen.
 */
export function probeOnScreen(el: unknown): boolean {
  if (!el) return Platform.OS !== "web";
  const node = el as { checkVisibility?(): boolean; getClientRects?(): { length: number } };
  if (typeof node.checkVisibility !== "function" && typeof node.getClientRects !== "function") return true;
  return surfaceVisible(node, (globalThis as { document?: { visibilityState?: string } }).document ?? {});
}

/** How often an open request looks again for a host coming on screen or leaving it (only while open). */
export const HOST_LOOK_MS = 250;
/** How long a shown request may sit with no host on screen before it's dropped. */
export const LEFT_BEHIND_MS = 1000;
/**
 * How long a request no host has shown yet may wait for one (one-shot-route-requests-act-once, invariant 452). A
 * request that navigated brings its own Home, which takes it from the route on mount, so this only drops one that
 * nothing on screen will show: kept, it opened on whatever later mounted this copy's Home (with two hosts, clicking the
 * Assistant opened Dispatch).
 */
export const NEVER_SHOWN_MS = 15_000;

/** Whether an open request is dropped now: shown and left behind, or never shown within NEVER_SHOWN_MS. */
export function requestExpired(r: { owner: number | null; shownAt: number | null; openedAt: number }, now: number): boolean {
  if (r.owner !== null) return false;
  return r.shownAt !== null ? now - r.shownAt >= LEFT_BEHIND_MS : now - r.openedAt >= NEVER_SHOWN_MS;
}


/** `now`: the clock (tests pin it, a-pinned-clock-reaches-every-instance). */
export function createHostSlot<R extends object>(opts: { now?: () => number } = {}) {
  const now = opts.now ?? (() => Date.now());
  let current: (R & { token: number }) | null = null;
  let token = 0;
  const listeners = new Set<() => void>();
  let version = 0;
  const hosts: { id: number; visible: () => boolean }[] = [];
  let hostIds = 0;
  let owner: number | null = null;
  /** When the open request was last on screen (null: never shown yet, so it waits for a host). */
  let shownAt: number | null = null;
  /** When the open request was opened. */
  let openedAt = 0;
  let fallback: ((r: R) => void) | null = null;
  let watch: ReturnType<typeof setInterval> | null = null;

  const pick = (keep: number | null) => pickHost(hosts.map(h => ({ id: h.id, visible: h.visible() })), keep);
  const notify = () => { version++; for (const l of listeners) l(); };
  const settle = () => {
    owner = current ? pick(owner) : null;
    if (current && owner !== null) shownAt = now();
    // Shown, then off screen for good (the developer left that Home): drop it, so it never comes back on its own on a
    // later screen nor swallows the next New. A short grace covers a host hidden for a frame mid-navigation.
    // Never shown at all within NEVER_SHOWN_MS: dropped too, so it never pops up on a Home mounted much later.
    if (current && requestExpired({ owner, shownAt, openedAt }, now())) { current = null; shownAt = null; }
    if (!current) shownAt = null;
    // A host can come on screen or leave it without mounting (Paseo brings a kept screen forward): while a request is
    // open, look again a few times a second. Closed, nothing runs.
    if (current && !watch) {
      watch = setInterval(look, HOST_LOOK_MS);
      (watch as { unref?: () => void }).unref?.();
    }
    if (!current && watch) { clearInterval(watch); watch = null; }
  };
  const emit = () => { settle(); notify(); };
  /** One look: a host came on screen or left it, or the request expired. The watch runs it a few times a second. */
  const look = () => { const before = owner, was = current; settle(); if (owner !== before || current !== was) notify(); };
  const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
  const snapshot = () => version;

  return {
    /**
     * Opens the request on the host on screen. With none on screen it is kept, and `navigate` (default: the fallback)
     * is asked to bring a surface that mounts one; the first host on screen then shows it. `navigate: null` never
     * navigates (a surface opened for this request, taking it on mount).
     */
    open(request: R, opts: { navigate?: ((r: R) => void) | null } = {}): void {
      current = { ...request, token: ++token };
      shownAt = null; openedAt = now();
      emit();
      if (owner === null) (opts.navigate === undefined ? fallback : opts.navigate)?.(request);
    },
    close(): void { current = null; emit(); },
    /** Test seam: what the watch does on its next beat, now. */
    look,
    now: () => current,
    /** Whether any host is on screen now. */
    shown: () => pick(null) !== null,
    /** Whether the open request is on screen now (a toggle closes only what the developer can see). */
    showing: () => !!current && pick(owner) !== null,
    setFallback(open: ((r: R) => void) | null): void { fallback = open; },
    /** Whether a request is open (shown or waiting for a host). */
    useOpen(): boolean { useSyncExternalStore(subscribe, snapshot, snapshot); return !!current; },
    /**
     * A host: registers while mounted and returns the request when it's this host's to show (else null), plus the
     * probe to render (always, so the host can tell whether it's on screen).
     */
    useHost(): { request: (R & { token: number }) | null; probe: ReactElement } {
      const [id] = useState(() => ++hostIds);
      const ref = useRef<unknown>(null);
      useEffect(() => {
        hosts.push({ id, visible: () => probeOnScreen(ref.current) });
        emit();
        return () => { const i = hosts.findIndex(h => h.id === id); if (i >= 0) hosts.splice(i, 1); emit(); };
      }, [id]);
      useSyncExternalStore(subscribe, snapshot, snapshot);
      const probe = <View ref={ref as never} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: "absolute", width: 0, height: 0 }} />;
      return { request: current && owner === id ? current : null, probe };
    },
  };
}
