/**
 * A PR link anywhere in Follow-up (invariants 461 `a-pr-link-previews-its-pr` and 462 `a-pr-link-opens-its-page`): what
 * a link names, where a press on it goes, and what the page shows while its read is out. Pure; client/pr-link.tsx draws it.
 */
import { forgeOf, graphiteUrl, prKeyOf, prOfUrl, prUrl } from "./forge";

export type PrLinkTarget = { key: string; repo: string; number: number; url: string };

/** The PR a link names (GitHub's and Graphite's PR pages, GitLab's merge requests), or null for any other link. */
export function prLinkOf(url: string | null | undefined): PrLinkTarget | null {
  if (!url) return null;
  const p = prOfUrl(url);
  return p ? { key: prKeyOf(p.repo, p.number), repo: p.repo, number: p.number, url } : null;
}

/** A press as the link sees it: the mouse button and the keys held (web; a phone's tap is button 0 with no keys). */
export type LinkPress = { button?: number; metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean; altKey?: boolean };

/**
 * Where a press on a PR link goes. With the Pull requests feature on, a plain press opens the PR's page in the Pull
 * requests tab; Cmd/Ctrl/Shift-click and the middle button open the browser, as they would on any link; off, the
 * browser as before.
 */
export function linkPressGoes(press: LinkPress | null | undefined, prsOn: boolean): "page" | "browser" {
  if (!prsOn) return "browser";
  if (press && ((press.button ?? 0) !== 0 || press.metaKey || press.ctrlKey || press.shiftKey)) return "browser";
  return "page";
}

/** How long the page waits on its read before it offers the PR on its forge (the read keeps going). */
export const FALLBACK_MS = 3_000;

/**
 * Whether the page's loading body shows "Open on GitHub" (or Graphite) under its loading line: after FALLBACK_MS, or at
 * once when the read failed. Never once the read is in. It sits in the loading body's own reserved row, so showing it
 * moves nothing.
 */
export const fallbackShown = (o: { loaded: boolean; failed: boolean; waited: number }): boolean => !o.loaded && (o.failed || o.waited >= FALLBACK_MS);

/**
 * Where "Open on …" takes a PR: Graphite when that's how its workspace ships it (`viaGraphite`, the workspace's
 * workflow), or when the developer pressed a Graphite link; else its own forge's page. GitLab is always GitLab.
 */
export function browserTarget(t: { repo: string; number: number; url?: string | null }, workflow: "graphite" | "github" | null): { url: string; site: "GitHub" | "Graphite" | "GitLab" } {
  if (forgeOf(t.repo) === "gitlab") return { url: prUrl(t.repo, t.number), site: "GitLab" };
  const graphite = workflow === "graphite" || (workflow === null && !!t.url && /^https:\/\/app\.graphite\.(com|dev)\//.test(t.url));
  return graphite ? { url: graphiteUrl(t.repo, t.number), site: "Graphite" } : { url: prUrl(t.repo, t.number), site: "GitHub" };
}

/** The Pull requests screen's params for a PR opened from a link: the PR, and that it came from a link (Back's cue). */
export const PR_FROM_LINK = "link";
export const linkParams = (t: PrLinkTarget, at: number): Record<string, string> => ({ item: t.key, from: PR_FROM_LINK, n: String(at),
  // How the link's PR ships: a Graphite link was made for a PR that ships there (invariant 23's rule), so Open on … follows it.
  via: /^https:\/\/app\.graphite\.(com|dev)\//.test(t.url) ? "graphite" : "github" });

/** The preview's width and tallest height: the pane's reading width, never past the window less its margins. */
export const PREVIEW_W = 640;
export const PREVIEW_MAX_H = 640;
/** Below this room under the link (and more above it), the preview opens above. */
export const PREVIEW_MIN_ROOM = 320;
const MARGIN = 8;
const GAP = 6;

export type PreviewSide = "right" | "left" | "below" | "above";
type Box = { left: number; top: number; bottom: number; right?: number };

/**
 * Where the preview sits (viewport coordinates). The side with the most room for its full size wins (2026-12-15, the
 * developer: a link in a chat card opened it below, over the side panel, with room beside it):
 * - beside the column the link sits in (`column`, the card or block holding it) when the preview's whole width fits
 *   there, on the side with more room: the text being read stays clear;
 * - else beside the link itself, below it or above it, whichever shows most of it (beside the link: its full height;
 *   below or above: the room on that side), below first on a tie, as before.
 * Beside, its top is the link's, moved up to stay on screen. It never covers the link, its height is capped to the room,
 * and it scrolls inside. The pointer crosses the GAP to it inside the hover's grace, as it does below.
 */
export function previewPlace(link: Box, view: { width: number; height: number }, column?: { left: number; right: number } | null): { left: number; top?: number; bottom?: number; width: number; maxHeight: number; above: boolean; side: PreviewSide } {
  const width = Math.max(0, Math.min(PREVIEW_W, view.width - 2 * MARGIN));
  const right = link.right ?? link.left;
  const tall = Math.max(0, Math.min(PREVIEW_MAX_H, view.height - 2 * MARGIN));
  const beside = (side: "right" | "left", x: number) => ({ left: x, top: Math.max(MARGIN, Math.min(link.top, view.height - MARGIN - tall)), width, maxHeight: tall, above: false, side });
  const fitsAt = (x: number) => x >= MARGIN && x + width <= view.width - MARGIN;
  // Beside the column first: nothing of what is being read is covered.
  // Of two sides that both fit, the one with more room (a chat column with the side panel on its right opens left).
  const besideOf = (l: number, r: number) => {
    const roomRight = view.width - MARGIN - (r + GAP), roomLeft = l - GAP - MARGIN;
    const order: ["right" | "left", number, number][] = [["right", r + GAP, roomRight], ["left", l - GAP - width, roomLeft]];
    if (roomLeft > roomRight) order.reverse();
    const hit = order.find(([, x]) => fitsAt(x));
    return hit ? beside(hit[0], hit[1]) : null;
  };
  if (column && column.right >= right && column.left <= link.left) { const b = besideOf(column.left, column.right); if (b) return b; }
  const left = Math.max(MARGIN, Math.min(link.left, view.width - width - MARGIN));
  const below = view.height - link.bottom - GAP - MARGIN;
  const over = link.top - GAP - MARGIN;
  const vertical = below < PREVIEW_MIN_ROOM && over > below
    ? { left, bottom: view.height - link.top + GAP, width, maxHeight: Math.max(0, Math.min(PREVIEW_MAX_H, over)), above: true, side: "above" as const }
    : { left, top: link.bottom + GAP, width, maxHeight: Math.max(0, Math.min(PREVIEW_MAX_H, below)), above: false, side: "below" as const };
  // Beside the link, when that shows more of it than below or above.
  if (tall > vertical.maxHeight) { const b = besideOf(link.left, right); if (b) return b; }
  return vertical;
}
