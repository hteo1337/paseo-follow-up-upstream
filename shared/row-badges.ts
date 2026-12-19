import { summary } from "./model";
import type { ListWorkspace } from "./list";
import { sendingOf, sinceWords } from "./sending";
import { sendDecision } from "./send-decision";
import { queuedWords } from "./view-r";

/**
 * Follow-up's badges on Paseo's sidebar workspace rows (Paseo 0.17.1+, `addWorkspaceRowBadgeItem`). One item per
 * signal the developer would switch off on its own in the sidebar's Show menu; today that's Done, which replaced the
 * emerald "Done" workspace label the worker used to write (invariant row-badges-replace-sidebar-labels).
 */
export type RowBadgeTone = "muted" | "success" | "warning" | "danger" | "info";
export type RowBadge = { icon: string; label: string; tone: RowBadgeTone; accessibilityLabel: string };

/** The Show menu's id, title and icon for the Done badge. */
export const DONE_BADGE = { id: "done", title: "Follow-up: Done", icon: "CircleCheck" } as const;

/**
 * Done on the row when Home shows the workspace as Done (`summary` says "done": declared, nothing blocking, nothing
 * waiting on the developer), with Home's icon and tone for that row. Null otherwise, and for workspaces Follow-up
 * doesn't follow.
 */
export function doneBadge(w: ListWorkspace | undefined, now: number): RowBadge | null {
  if (!w || !w.enable_tracking || w.archived) return null;
  if (summary(w, now).status !== "done") return null;
  return { icon: DONE_BADGE.icon, label: "Done", tone: "success", accessibilityLabel: "Follow-up: Done" };
}

/** The Show menu's id, title and icon for the Waiting badge (invariant 463). */
export const WAITING_BADGE = { id: "waiting", title: "Follow-up: Waiting", icon: "Clock" } as const;

/**
 * a-held-send-says-since-when (invariant 463): a message Follow-up queued to go out on its own that is past its settle
 * minute and still waits says so on the sidebar row: what and since when ("Restack waiting since 16:09"), why in its
 * accessibility label (the tooltip). Muted while it only waits for the main agent's own turn; amber for anything else
 * that holds it (the hourly pace, the turns at once, GitHub's answer, the last message). Null otherwise.
 */
export function waitingBadge(w: ListWorkspace | undefined, now: number, timeZone?: string): RowBadge | null {
  if (!w || !w.enable_tracking || w.archived) return null;
  const s = sendingOf(w, now);
  if (!s || s.state !== "queued" || !s.since) return null;
  const b = w.batches.find(b => b.id === s.batchId);
  if (!b) return null;
  const label = queuedWords(b.tasks.map(t => ({ kind: t.kind, sent: false })), sinceWords(s.since, now, timeZone)) ?? s.line;
  const agentOnly = sendDecision(w, now, { batch: b }).waitingOn === "agent";
  return { icon: WAITING_BADGE.icon, label, tone: agentOnly ? "muted" : "warning", accessibilityLabel: `Follow-up: ${label} · ${s.why}` };
}
