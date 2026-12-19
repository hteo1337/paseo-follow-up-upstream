/**
 * Setup's "Use Follow-up as your sidebar" group (invariant 289, the-sidebar-step-shows-only-where-it-helps). Paseo keeps
 * the sidebar view choice in its own app storage. Paseo 0.21 gives plugins `client.sidebarView` (`isActive`, `select`,
 * `subscribe`), so the group is one click there (invariant 801, one-click-sidebar-where-paseo-allows-it). Older Paseo
 * gives no way to set it or to open Settings → Sidebar, so the group names the place and shows a picture of it.
 */

/** Follow-up's sidebar view id (index.client.tsx `addSidebarView`), what `client.sidebarView` takes. */
export const SIDEBAR_VIEW_ID = "needs-you";

/** Where the choice is, in Paseo's own words; the last part is Follow-up's view title (index.client.tsx). */
export const SIDEBAR_SETUP_PLACE = "Settings → Sidebar → View → Follow-up: Needs you";

/** Paseo's Settings → Sidebar with Follow-up picked (fictional harness data), in the theme's own variant. */
export const SIDEBAR_SETUP_IMAGE = {
  light: "https://raw.githubusercontent.com/tomgrin10/paseo-follow-up/main/docs/screenshots/follow-up-sidebar-setup-light.png",
  dark: "https://raw.githubusercontent.com/tomgrin10/paseo-follow-up/main/docs/screenshots/follow-up-sidebar-setup-dark.png",
  /** Its pixel size, so the frame holds its shape before it loads. */
  width: 1440, height: 248,
  alt: "Paseo's Settings, Sidebar page: the View setting set to Follow-up: Needs you",
} as const;

/**
 * `offered`: this Paseo has sidebar views and Follow-up registered its view. `chosen`: Follow-up's view is on screen as
 * the sidebar. The group shows only when it can help: offered and not chosen yet.
 */
export function sidebarSetupShown({ offered, chosen }: { offered: boolean; chosen: boolean }): boolean {
  return offered && !chosen;
}

/** How the group offers it: one click where Paseo lets a plugin switch the view (0.21+), else the place and its picture. */
export function sidebarSetupWay(canSelect: boolean): "button" | "picture" {
  return canSelect ? "button" : "picture";
}

/**
 * An agent's `use_sidebar_view` (Display `sidebar_view_request`): open clients switch Follow-up's view on once each.
 * A device applies a request newer than the last one it applied and at most `SIDEBAR_REQUEST_FRESH_MS` old, so a
 * device opened tomorrow, or a client restarting on a recalled document, never switches on yesterday's request.
 */
export type SidebarViewRequest = { at: string; by: string; view?: SidebarViewChoice };
/** Which sidebar an agent's request asks for: Follow-up's view, or Paseo's own default list. */
export type SidebarViewChoice = "follow-up" | "default";
export const SIDEBAR_VIEW_CHOICES = ["follow-up", "default"] as const;
export const SIDEBAR_REQUEST_FRESH_MS = 10 * 60_000;
export function sidebarRequestDue(request: unknown, applied: string | null, now: number): request is SidebarViewRequest {
  if (!request || typeof request !== "object") return false;
  const at = (request as { at?: unknown }).at;
  if (typeof at !== "string") return false;
  const t = Date.parse(at);
  if (!Number.isFinite(t) || now - t > SIDEBAR_REQUEST_FRESH_MS || t - now > SIDEBAR_REQUEST_FRESH_MS) return false;
  return applied === null || !Number.isFinite(Date.parse(applied)) || t > Date.parse(applied);
}
