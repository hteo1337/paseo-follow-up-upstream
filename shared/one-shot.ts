/**
 * one-shot-route-requests-act-once (invariant 452): a request carried in a screen's route (`?new=<token>` opens
 * Dispatch, `?ask=` focuses the Assistant's reply box, `?next=` relays "& next", `?setup=` reopens setup) acts once per
 * page, never again when that screen mounts again with the same route. Paseo mounts it again on its own: its host
 * picker moves the route, params and all, to another host (that host's copy of Follow-up mounts Home with the same
 * `new`), a host that drops and reconnects remounts its screens, and a plugin reload or update does too. With two hosts
 * the developer saw Dispatch open by itself (2026-12-14). Pure, so tests and both copies agree.
 */

/** A token older than this is stale on arrival (a page reload restores an old route): it never acts. */
export const ONE_SHOT_MS = 10 * 60_000;
/** How many tokens the page remembers per kind; the oldest are dropped first. */
export const ONE_SHOT_KEEP = 50;

/**
 * A page-unique token for a one-shot request: when it was made, then a random part, so two hosts' copies of Follow-up
 * on one page (each with its own counters) never mint the same token.
 */
export function oneShotToken(now: number = Date.now(), random: () => number = Math.random): string {
  return `${now}-${Math.floor(random() * 36 ** 6).toString(36)}`;
}

/** When a token was made, or null for one that carries no time (an older copy's plain counter). */
export function tokenTime(token: string): number | null {
  const m = /^(\d{12,})(?:-|$)/.exec(token);
  return m ? Number(m[1]) : null;
}

/**
 * Whether a one-shot request acts now: not taken on this page before, and not stale. A token with no time (an older
 * copy's counter, `String(++n)`) still acts once.
 */
export function oneShotActs(token: string | null | undefined, taken: ReadonlySet<string>, now: number): boolean {
  if (!token) return false;
  if (taken.has(token)) return false;
  const at = tokenTime(token);
  return at === null || now - at <= ONE_SHOT_MS;
}

/** The remembered tokens after taking `token`, newest last, at most ONE_SHOT_KEEP. */
export function remember(list: readonly string[], token: string): string[] {
  const next = [...list.filter(t => t !== token), token];
  return next.length > ONE_SHOT_KEEP ? next.slice(next.length - ONE_SHOT_KEEP) : next;
}
