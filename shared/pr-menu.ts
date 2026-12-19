import { changeNoun, refOf } from "./forge";
import { RERUN_LABEL } from "./rerun-checks";
import { english } from "./i18n";
import { graphiteUrl } from "./forge";
import { changesAsk, forgeActs, refuseWhy, type InboxPr, type Row } from "./pr-inbox";
import type { RowMenuItem } from "./row-menu";

/**
 * The Pull requests page's row menu (invariant 371, `prs-row-menu`): the ⋯ on a row, right-click, the menu key and a
 * long-press all open this list. Pure, so the page, the tests and agents read the same items. Every row has Open on
 * its forge, Copy link and Send to an agent (Open workspace instead for a PR a tracked workspace owns, as the pane);
 * each section adds its others from DESIGN.md's table, never its own primary (that is the row's button). An action the
 * forge can't take (FORGE_ACTIONS) or a surface can't serve (Dispatch off) is left out, never shown dead. Each item's
 * ROW_ACTIONS entry names the agent tool that does the same (agent parity).
 */
export const PR_MENU_ACTIONS = ["pr_open", "pr_copy_link", "pr_send_agent", "pr_open_workspace", "pr_auto_merge", "pr_draft", "pr_pick_reviewers", "pr_rerun_checks", "pr_dequeue", "pr_fast_track", "pr_fast_track_graphite"] as const;

export type PrMenuInput = {
  row: Row;
  /** A tracked workspace owns the PR and the host can open it. */
  workspace: boolean;
  /** Dispatch is on (its feature switch): Send to an agent opens its form. */
  dispatch: boolean;
  /** A phone: no hover, so the buttons a desktop row shows on hover are here (invariant 327). */
  noHover?: boolean;
};

/**
 * What Send to an agent puts in Dispatch's note: review someone else's PR; on your own, fix the review comments when
 * there are some to fix (unresolved threads or changes requested), else just work on it.
 */
export function sendWords(row: Row): string {
  const short = changeNoun([row.pr.repo]).short;
  if (!row.mine) return `Review this ${short}`;
  const p = row.pr;
  return changesAsk(p) || p.threads.fromOthers && p.threads.total > p.threads.resolved ? "Fix review comments" : `Work on this ${short}`;
}

/** Copy stack: one `#N title` line per PR, head first as the rail draws it (refOf's sigil: GitLab reads `!N`). */
export function stackLines(prs: readonly Pick<InboxPr, "repo" | "number" | "title">[]): string {
  return [...prs].reverse().map(p => `${refOf(p.repo, p.number)} ${p.title}`).join("\n");
}

export function prRowMenu({ row, workspace, dispatch, noHover = false }: PrMenuInput): RowMenuItem[] {
  const p = row.pr;
  const site = changeNoun([p.repo]).site;
  const items: RowMenuItem[] = [
    { key: "open", action: "pr_open", label: `Open on ${site}`, icon: "ExternalLink", arg: p.url },
    { key: "copy", action: "pr_copy_link", label: "Copy link", icon: "Link", arg: p.url },
  ];
  if (workspace) items.push({ key: "workspace", action: "pr_open_workspace", label: "Open workspace", icon: "PanelRightOpen", arg: p.workspace });
  else if (dispatch) items.push({ key: "send", action: "pr_send_agent", label: "Send to an agent", icon: "Bot", hint: sendWords(row), arg: sendWords(row) });
  // Rerun failed checks (invariant 476): anyone's PR with failed checks, given write access; the rule pr_batch refuses by.
  if (refuseWhy("rerun_checks", row) === null) items.push({ key: "rerun", action: "pr_rerun_checks", label: RERUN_LABEL, icon: "RotateCcw" });
  if (!row.mine || p.state !== "OPEN") return items;
  const s = row.section;
  // A stacked child sits in its base's section but may have reviewers of its own: offer only what pr_batch takes.
  if (s === "noreviewers" && refuseWhy("add_reviewers", row) === null) items.push({ key: "reviewers", action: "pr_pick_reviewers", label: "Pick reviewers…", icon: "UserPlus" });
  // Auto-merge is Waiting on others' own button; on No reviewers yet it's here while the forge can turn it on. Ready to
  // merge gets it only to turn off: a PR that can merge now merges (DESIGN.md: Auto-merge shows while Merge is waiting),
  // and pr_batch refuses auto_merge there ("ready now"), so the menu never offers what the batch refuses.
  const autoOff = p.autoMerge && forgeActs(p.repo, "auto_merge_off");
  // On a phone (no hover) Waiting on others' own button is here too: docs/prs.md, invariant 327.
  const autoOn = !p.autoMerge && !p.draft && p.canMerge && forgeActs(p.repo, "auto_merge") && (s === "noreviewers" || (noHover && s === "waiting"));
  if (autoOff) items.push({ key: "auto", action: "pr_auto_merge", label: "Turn off auto-merge", icon: "CircleOff", arg: "auto_merge_off" });
  else if (autoOn) items.push({ key: "auto", action: "pr_auto_merge", label: "Auto-merge", icon: "GitMerge", arg: "auto_merge", hint: "Once checks and reviews pass" });
  if (s === "waiting" && !p.draft && forgeActs(p.repo, "draft")) items.push({ key: "draft", action: "pr_draft", label: "Mark as draft", icon: "FilePen" });
  // The merge queue (invariant 829): Remove on a queued PR; Fast-track on one ready to merge (GitHub's jump, or, where
  // Graphite runs the queue, its own queue dialog on Graphite, the only place it offers one).
  // A PR on a merged PR's branch (invariant 1014): the row's own Retarget, here too for a phone's long-press.
  if (refuseWhy("retarget", row) === null && p.baseMerged) items.push({ key: "retarget", action: "pr_retarget", label: english("prs.baseMerged.retarget", { branch: p.baseMerged.into }), icon: "GitBranch", arg: p.baseMerged.into });
  if (refuseWhy("dequeue", row) === null) items.push({ key: "dequeue", action: "pr_dequeue", label: english("prs.queue.remove"), icon: "ListX" });
  if (refuseWhy("fast_track", row) === null) items.push({ key: "fast", action: "pr_fast_track", label: english("prs.queue.fastTrack"), icon: "Zap", hint: english("prs.queue.fastTrackHint") });
  else if (p.queue?.kind === "graphite" && s === "ready" && !row.parent) items.push({ key: "fast", action: "pr_fast_track_graphite", label: english("prs.queue.fastTrackGraphite"), icon: "Zap", hint: english("prs.queue.fastTrackGraphiteHint"), arg: graphiteUrl(p.repo, p.number) });
  return items;
}

/**
 * Retry on a failed Add reviewers asks the same logins the developer picked (Pick reviewers…), never the saved list in
 * their place; a row's own Add reviewers (nothing picked) asks the saved list as before.
 */
export function retryReviewers(action: string, picked: readonly string[] | undefined): string[] | undefined {
  return action === "add_reviewers" && picked?.length ? [...picked] : undefined;
}
