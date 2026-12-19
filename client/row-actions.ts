import { english, type Tr } from "../shared/i18n";
import { displayValues } from "./display-store";
import { useEffect, useMemo, useRef } from "react";
import { usePaseo } from "@getpaseo/plugin/client";
import { ownerPaseoFor, useRoutedRpc as useRpc } from "./fleet";
import { copyText, useToast } from "@getpaseo/plugin/client/ui";
import { useQueryClient } from "@tanstack/react-query";
import { controlRpc, sendRpc, setFollowSettingsRpc, workspaceAboutRpc } from "../shared/contracts";
import { needsYou, workspaceSnoozed } from "../shared/attention";
import { snoozeUntil, wakeLabel } from "../shared/inbox";
import { rowMenu, type LaterChoice, type RowMenuItem } from "../shared/row-menu";
import type { Workstream } from "../shared/home";
import { aboutKey } from "./about";
import { openRename } from "./rename";
import { openReportSheet } from "./report-issue";
import { bindToast, pushToast, runAction } from "./toast-store";
import { confirmRemoval, dropRemoval, hideNow, restoreNow } from "./pending-removals";
import { cardRemoval, type ShownCard } from "../shared/optimistic-removals";
import type { HomeSources } from "./home-data";
import { textNow, useText } from "./i18n";
import { openNew } from "./new";
import type { SectionOp } from "../shared/pr-sections";
import type { SortKey } from "../shared/pr-inbox";

/** What the surface showing the menu does for the moves that leave the list (open, answer, ask). */
export type RowMenuHost = {
  sources: HomeSources;
  openFull: (s: Workstream) => void;
  openQuestion: (s: Workstream, questionId: string) => void;
  /** Pre-fills an Overseer ask; absent where there's no omnibox. */
  prefillAsk?: (text: string) => void;
  /** The Overseer is on, so an ask has somewhere to go. */
  overseerOn: boolean;
  /** Opens Follow-up's settings: the menu lists Follow-up settings (the workspace view's More, in place of a second gear). */
  openSettings?: () => void;
};

/**
 * The row menu for a Home list: `build` lists what applies to a row, `pick` runs one move. Every move goes through
 * `runAction` (the menu is already closed; the result shows as a toast) and reuses the RPC its usual button calls.
 */
export function useRowMenu(host: RowMenuHost) {
  const tr = useText();
  const toast = useToast();
  useEffect(() => { bindToast(toast); }, [toast]);
  const cache = useQueryClient();
  // Archive is Paseo's own request (archive_workspace_request, what Paseo's Archive sends), on the host's API when it has it.
  const paseoApi = usePaseo() as { workspaces?: { archive?: (id: string) => Promise<{ error: string | null; canceled?: boolean }>; ref?: (id: string) => { setPinned?: (pinned: boolean) => Promise<{ pinnedAt: string | null }> } } } | null;
  const send = useRpc(sendRpc); const control = useRpc(controlRpc); const about = useRpc(workspaceAboutRpc); const setFollow = useRpc(setFollowSettingsRpc);
  // Read through a ref so build and pick stay one stable pair: the list's memoised rows compare them by identity.
  // A row another host owns (the merged sidebar list): that host's own Paseo API (fleet-sources-route-to-the-owner).
  const apiFor = (id: string) => (ownerPaseoFor(id) as unknown as typeof paseoApi) ?? paseoApi;
  const archiveWorkspace = typeof paseoApi?.workspaces?.archive === "function" ? (id: string) => apiFor(id)!.workspaces!.archive!(id) : null;
  // Pin to top / Unpin: Paseo's own setWorkspacePinned, on hosts whose workspace handle has it.
  const setPinned = typeof paseoApi?.workspaces?.ref === "function" ? (id: string, pinned: boolean) => {
    const ref = apiFor(id)!.workspaces!.ref!(id);
    if (typeof ref?.setPinned !== "function") throw new Error(textNow()("needsYou.rowActions.thisPaseoCanTPinWorkspaces"));
    return ref.setPinned(pinned);
  } : null;
  const current = useRef({ host, send, control, about, setFollow, cache, archiveWorkspace, setPinned });
  current.current = { host, send, control, about, setFollow, cache, archiveWorkspace, setPinned };
  return useMemo(() => {
    const tr: import("../shared/i18n").Tr = (key, vars) => textNow()(key, vars);
    const deps = () => current.current;
    const build = (s: Workstream) => {
      const { sources: { inbox, live, paseo }, prefillAsk, overseerOn } = deps().host;
      const row = s.agentId ? inbox.rows().find(r => r.agentId === s.agentId) ?? null : null;
      const w = s.workspaceId ? live.get(s.workspaceId) ?? null : null;
      const needs = w ? needsYou(w) : [];
      // A workspace-only Needs-you row: Home's own row for the workspace, with needs and no agent flag behind it.
      const wsOnly = !!w && s.key === `ws:${w.id}` && needs.length > 0 && !row?.needs;
      const wsSnooze = wsOnly && w!.snooze && workspaceSnoozed(w!, needs, Date.now()) ? w!.snooze : null;
      const workspaceLater = wsOnly ? { snoozedUntil: wsSnooze ? wakeLabel({ until: wsSnooze.until, at: wsSnooze.at }, Date.now()) || null : null } : null;
      const listed = s.workspaceId ? paseo.get(s.workspaceId) : undefined;
      // Archive facts of a row Paseo's state drew alone: one read, when its menu opens (paseo-lists-come-from-the-host).
      if (listed && s.workspaceId) (paseo as { details?: (id: string) => void }).details?.(s.workspaceId);
      return rowMenu({ t: textNow(), summaries: displayValues()?.enable_summaries !== false, s, workspaceLater, flagged: !!row?.needs, snoozedUntil: row?.needs && row.snooze ? wakeLabel(row.snooze, Date.now()) || null : null, w, needs, branch: listed?.branch ?? null, canAsk: !!prefillAsk && overseerOn,
        archive: deps().archiveWorkspace ? listed?.archive ?? null : null, settings: !!deps().host.openSettings, filters: deps().host.sources.extras.view(), ...(deps().setPinned && listed && "pinnedAt" in listed ? { pinnedAt: listed.pinnedAt ?? null } : {}) });
    };
    const pick = (s: Workstream, item: RowMenuItem): Promise<boolean> => {
      const { host: { sources: { inbox, live }, openFull, openQuestion, prefillAsk }, send, control, about, setFollow, cache, archiveWorkspace } = deps();
      const after = () => { live.refresh(); inbox.refresh(); };
      const w0 = (id: string) => id ? live.get(id) ?? null : null;
      const workspaceId = s.workspaceId ?? "";
      const arg = item.arg ?? "";
      switch (item.action) {
        // Later and Sign off: the Undo bar already says it and offers Undo; no toast on top.
        case "later": return runAction({ label: textNow()("moves.later"), run: () => inbox.snooze([s.agentId!], snoozeUntil(arg as LaterChoice, new Date())), success: null }, `later:${s.key}`);
        case "bring_back": return runAction({ label: tr("needsYou.rowActions.bringBackNow"), run: () => inbox.unsnooze([s.agentId!]), success: tr("needsYou.rowActions.backInNeedsYou") }, `bring_back:${s.key}`);
        // Workspace Later: the same Undo bar as an agent's Later; Undo puts back whatever workspace snooze this replaced.
        case "later_ws": {
          const prev = w0(workspaceId)?.snooze ?? null;
          const until = snoozeUntil(arg as LaterChoice, new Date());
          return runAction({ label: textNow()("moves.later"), run: async () => {
            await control({ workspaceId, snooze: { until } }); after();
            inbox.noteLater(s.title, until, async () => { await control({ workspaceId, snooze: prev && Date.parse(prev.until) > Date.now() || prev?.until === "next-event" ? { until: prev.until } : null }); after(); }, s.key);
          }, success: null }, `later_ws:${workspaceId}`);
        }
        case "bring_back_ws": return runAction({ label: tr("needsYou.rowActions.bringBackNow"), run: async () => { await control({ workspaceId, snooze: null }); after(); }, success: tr("needsYou.rowActions.backInNeedsYou") }, `bring_back_ws:${workspaceId}`);
        case "sign_off": return runAction({ label: textNow()("moves.signOff"), run: () => inbox.signOff([s.agentId!]), success: null }, `sign_off:${s.key}`);
        case "answer": return runAction({ label: tr("needsYou.rowActions.answer"), run: async () => openQuestion(s, arg), success: null });
        case "send_repairs": return runAction({ label: tr("needsYou.rowActions.sendRepairs"), run: async () => { const r = await send({ workspaceId, batchId: arg }); after(); return r; },
          success: r => {
            const b = r.batches.find(x => x.id === arg);
            if (!b || ["sent", "sending", "completed"].includes(b.state)) return tr("needsYou.rowActions.sentToTheMainAgent");
            if (b.state === "pending") return tr("needsYou.rowActions.queuedItGoesOutWhenTheAgent");
            if (b.state === "uncertain") return tr("needsYou.rowActions.deliveryWasnTConfirmedCheckTheAgent");
            throw new Error(b.result || textNow()("needsYou.rowActions.theRepairsCouldnTBeSent"));
          } }, `send:${workspaceId}`);
        case "retry_batch": return runAction({ label: tr("needsYou.rowActions.retryMessage"), run: async () => { const w = await control({ workspaceId, retryBatchId: arg }); after(); return w; },
          // Ask to finish again sends the new Done check in the same click (controlAndSend).
          success: w => w.batches.find(b => b.id === arg)?.movedOn?.reason === "Asked again." ? textNow()("needsYou.rowActions.askedTheMainAgentToFinish") : textNow()("needsYou.rowActions.queuedToSendAgain") }, `retry:${workspaceId}`);
        case "clear_hold": return runAction({ label: tr("needsYou.rowActions.resumeFollowUp"), run: async () => { await control({ workspaceId, clearHold: true }); after(); }, success: tr("needsYou.rowActions.followUpResumed") }, `hold:${workspaceId}`);
        case "open_chat": return runAction({ label: tr("needsYou.rowActions.open"), run: async () => openFull(s), success: null });
        case "settings": return runAction({ label: tr("needsYou.rowActions.followUpSettings"), run: async () => deps().host.openSettings?.(), success: null });
        case "ask_overseer": return runAction({ label: tr("needsYou.rowActions.askTheAssistant"), run: async () => prefillAsk?.(textNow()("needsYou.rowActions.about", { subject: s.title })), success: null });
        // Important (invariant 319): the row moves to the top of Needs you, after blocking asks, and wears the star.
        case "important": return runAction({ label: tr("needsYou.rowActions.markImportant"), run: async () => { await control({ workspaceId, important: true }); after(); }, success: tr("needsYou.rowActions.isImportant", { title: s.title }), failure: tr("needsYou.rowActions.couldnTMarkImportant", { title: s.title }) }, `important:${workspaceId}`);
        case "not_important": return runAction({ label: tr("needsYou.rowActions.notImportant"), run: async () => { await control({ workspaceId, important: false }); after(); }, success: tr("needsYou.rowActions.isNoLongerImportant", { title: s.title }), failure: tr("needsYou.rowActions.couldnTChange", { title: s.title }) }, `important:${workspaceId}`);
        case "pin": return runAction({ label: tr("needsYou.rowActions.pinToTop"), run: async () => { await deps().setPinned!(workspaceId, true); }, success: tr("needsYou.rowActions.pinned", { title: s.title }), failure: tr("needsYou.rowActions.couldnTPin", { title: s.title }) }, `pin:${workspaceId}`);
        case "only": return runAction({ label: tr("needsYou.rowActions.showOnly"), run: async () => { deps().host.sources.extras.setView({ projects: [arg] }); }, success: null });
        case "unpin": return runAction({ label: tr("needsYou.rowActions.unpin"), run: async () => { await deps().setPinned!(workspaceId, false); }, success: tr("needsYou.rowActions.unpinned", { title: s.title }), failure: tr("needsYou.rowActions.couldnTUnpin", { title: s.title }) }, `pin:${workspaceId}`);
        case "copy_name": return runAction({ label: tr("needsYou.rowActions.copyWorkspaceName"), run: () => copyText(arg), success: tr("needsYou.rowActions.workspaceNameCopied"), failure: tr("needsYou.rowActions.couldnTCopyHere") });
        case "copy_id": return runAction({ label: tr("needsYou.rowActions.copyWorkspaceID"), run: () => copyText(arg), success: tr("needsYou.rowActions.workspaceIDCopied"), failure: tr("needsYou.rowActions.couldnTCopyHere") });
        case "copy_branch": return runAction({ label: tr("needsYou.rowActions.copyBranch"), run: () => copyText(arg), success: tr("needsYou.rowActions.branchNameCopied"), failure: tr("needsYou.rowActions.couldnTCopyHere") });
        case "rewrite_summary": return runAction({ label: tr("needsYou.rowActions.rewriteSummary"), run: async () => cache.setQueryData(aboutKey(workspaceId), await about({ workspaceId, open: true, refresh: true })), success: tr("needsYou.rowActions.summaryRewritten") }, `about:${workspaceId}`);
        case "report": return runAction({ label: tr("needsYou.rowActions.reportAnIssue"), run: async () => openReportSheet({ kind: "bug", workspaceId, about: workspaceId, aboutTitle: s.title }), success: null });
        case "rename_ai": return runAction({ label: tr("needsYou.rowActions.renameTitleWithAI"), run: async () => openRename({ workspaceId, title: s.title }), success: null });
        case "make_main": return runAction({ label: tr("needsYou.rowActions.makeMainAgent"), run: async () => { await control({ workspaceId, mainAgentId: arg }); after(); }, success: tr("needsYou.rowActions.isNowTheMainAgent", { detail: s.agent ?? textNow()("needsYou.rowActions.thatAgent") }) }, `main:${workspaceId}`);
        case "stop_following": return runAction({ label: tr("needsYou.rowActions.stopFollowing"), run: async () => { await setFollow({ workspace: { workspaceId, follow: false } }); after(); }, success: tr("needsYou.rowActions.stoppedFollowing", { title: s.title }) }, `follow:${workspaceId}`);
        // Only from the confirm step's button (RowMenu's choose). Paseo's reply carries its reason when it refuses.
        case "archive": return runAction({ label: tr("needsYou.rowActions.archive"), failure: tr("needsYou.rowActions.couldnTArchive", { title: s.title }), run: async () => {
          if (!archiveWorkspace) throw new Error(textNow()("needsYou.rowActions.thisPaseoCanTArchiveFromAPlugin"));
          const r = await archiveWorkspace(workspaceId);
          // An Undo from Paseo's own app cancels the archive mid-way: the workspace stays, which is no failure.
          if (r.canceled) { after(); return "undone" as const; }
          if (r.error) throw new Error(r.error);
          after();
          return "archived" as const;
        }, success: r => r === "undone" ? textNow()("needsYou.rowActions.staysItsArchiveWasUndone", { subject: s.title }) : textNow()("needsYou.rowActions.archivedItSUnderArchivedInSearch", { subject: s.title }) }, textNow()("needsYou.rowActions.archive2", { subject: workspaceId }));
        // A card's ⋯ menu runs these through runCardAction below; a row never lists them.
        default: return Promise.resolve(false);
      }
    };
    return { build, pick: (s: Workstream, item: RowMenuItem) => { void pick(s, item); } };
  }, []);
}

/** What a shown card's ⋯ menu acts on (client/shown-cards.tsx). */
export type CardMenuTarget = {
  workspaceId: string; id: string; title: string; keep: boolean;
  act: (id: string, action: "remove" | "undo" | "keep" | "unkeep") => Promise<{ message: string }>;
  openLarge: () => void;
  /** The workspace's cards as drawn: Undo puts this one back where it stood. */
  shown?: readonly ShownCard[];
};

/**
 * A shown card's ⋯ menu: the same runAction as a row's (the menu is closed; a double tap runs once; a failure is a
 * toast with Retry). Remove acts on the pick, with no confirm step: the card is gone at once and its toast carries Undo
 * for 10 s (every-remove-is-instant). Undo is instant too: the card is back in its place on the click, and goes again
 * with a note if the server refuses.
 */
export function runCardAction(item: Pick<RowMenuItem, "action">, c: CardMenuTarget, t: Tr = english): Promise<boolean> {
  const key = `card:${c.workspaceId}:${c.id}`;
  switch (item.action) {
    case "card_open": return runAction({ label: t("needsYou.rowActions.openLarge"), run: async () => c.openLarge(), success: null });
    case "card_keep": return runAction({ label: c.keep ? t("needsYou.rowActions.letItFoldWhenOld") : t("needsYou.rowActions.keep"), run: () => c.act(c.id, c.keep ? "unkeep" : "keep"), success: r => r.message,
      failure: c.keep ? t("needsYou.rowActions.couldnTLetItFold") : t("needsYou.rowActions.couldnTKeepIt") }, key);
    // every-remove-is-instant: the card is gone on the click (hideNow, before the request; Retry hides it again); a
    // refusal brings it back with the reason, and one already gone elsewhere stays gone with nothing to say.
    case "card_remove": {
      const what = cardRemoval(c.id);
      const index = c.shown?.findIndex(x => x.id === c.id) ?? -1;
      const restore = index >= 0 ? { card: c.shown![index], index } : {};
      const undo = () => void runAction({ label: t("needsYou.rowActions.undo"), run: () => { restoreNow(c.workspaceId, what, restore); return c.act(c.id, "undo"); }, success: null, failure: t("needsYou.rowActions.couldnTBringBack", { title: c.title }),
        onError: () => dropRemoval(c.workspaceId, what), onSuccess: () => confirmRemoval(c.workspaceId, what) }, key);
      return runAction({ label: t("needsYou.rowActions.remove"), run: () => { hideNow(c.workspaceId, what); return c.act(c.id, "remove"); }, success: null, failure: t("needsYou.rowActions.couldnTRemove", { title: c.title }),
        onError: () => dropRemoval(c.workspaceId, what), reconcile: () => confirmRemoval(c.workspaceId, what),
        onSuccess: () => { confirmRemoval(c.workspaceId, what); pushToast("info", t("needsYou.rowActions.removed", { title: c.title }), [{ label: t("needsYou.rowActions.undo"), onPress: undo }], { durationMs: 10_000 }); } }, key);
    }
    default: return Promise.resolve(false);
  }
}

/** What a resource row's … menu acts on (client/view-r.tsx): the view's own handlers, each the page's path. */
export type ResourceMenuTarget = { title: string; details: () => void; copy: () => Promise<unknown>; pin: () => void; unpin: () => void };

/**
 * A resource row's … menu (invariant 287): the same runAction as a row's. Pin and Unpin are usePinResource's, the
 * page's buttons and link_item / unlink_item's path; they toast for themselves.
 */
export function runResourceAction(item: Pick<RowMenuItem, "action">, r: ResourceMenuTarget, t: Tr = english): Promise<boolean> {
  switch (item.action) {
    case "resource_details": return runAction({ label: t("needsYou.rowActions.details"), run: async () => r.details(), success: null });
    case "resource_copy": return runAction({ label: t("needsYou.rowActions.copyLink"), run: () => r.copy(), success: t("needsYou.rowActions.linkCopied"), failure: t("needsYou.rowActions.couldnTCopyTheLink") });
    case "resource_pin": return runAction({ label: t("needsYou.rowActions.pin"), run: async () => r.pin(), success: null });
    case "resource_unpin": return runAction({ label: t("needsYou.rowActions.unpin"), run: async () => r.unpin(), success: null });
    default: return Promise.resolve(false);
  }
}

/** What a Pull requests row's menu acts on (client/prs.tsx): the page's own handlers, each its button's path. */
export type PrMenuTarget = {
  url: string; title: string; openLink: (url: string) => void; openWorkspace?: () => void;
  /** follow.pr-batch, the path the row's buttons and pr_batch run. */ act: (action: "auto_merge" | "auto_merge_off" | "draft" | "rerun_checks" | "dequeue" | "fast_track" | "retarget") => void;
  /** Opens the pane on the PR with the reviewer picker showing. */ pickReviewers: () => void;
};

/**
 * A Pull requests row's menu (invariant 371): the same runAction as a row's. Send to an agent opens Dispatch's form
 * with the PR as the source and the page's words as the note; it never starts anything by itself (docs/dispatch.md).
 */
export function runPrAction(item: Pick<RowMenuItem, "action" | "arg">, p: PrMenuTarget, t: Tr = english): Promise<boolean> {
  switch (item.action) {
    case "pr_open": return runAction({ label: t("needsYou.rowActions.open"), run: async () => p.openLink(p.url), success: null });
    case "pr_copy_link": return runAction({ label: t("needsYou.rowActions.copyLink"), run: () => copyText(p.url), success: t("needsYou.rowActions.linkCopied"), failure: t("needsYou.rowActions.couldnTCopyTheLink") });
    case "pr_send_agent": return runAction({ label: t("needsYou.rowActions.sendToAnAgent"), run: async () => openNew({ source: p.url, note: item.arg }), success: null });
    case "pr_open_workspace": return runAction({ label: t("needsYou.rowActions.openWorkspace"), run: async () => p.openWorkspace?.(), success: null });
    case "pr_auto_merge": return runAction({ label: item.arg === "auto_merge_off" ? t("needsYou.rowActions.turnOffAutoMerge") : t("needsYou.rowActions.autoMerge"), run: async () => p.act(item.arg === "auto_merge_off" ? "auto_merge_off" : "auto_merge"), success: null });
    case "pr_draft": return runAction({ label: t("needsYou.rowActions.markAsDraft"), run: async () => p.act("draft"), success: null });
    case "pr_rerun_checks": return runAction({ label: t("prs.rerun.label"), run: async () => p.act("rerun_checks"), success: null });
    case "pr_pick_reviewers": return runAction({ label: t("needsYou.rowActions.pickReviewers"), run: async () => p.pickReviewers(), success: null });
    case "pr_dequeue": return runAction({ label: t("prs.queue.remove"), run: async () => p.act("dequeue"), success: null });
    case "pr_retarget": return runAction({ label: t("prs.baseMerged.retarget", { branch: item.arg ?? "" }), run: async () => p.act("retarget"), success: null });
    case "pr_fast_track": return runAction({ label: t("prs.queue.fastTrack"), run: async () => p.act("fast_track"), success: null });
    case "pr_fast_track_graphite": return runAction({ label: t("prs.queue.fastTrackGraphite"), run: async () => p.openLink(item.arg ?? p.url), success: null });
    default: return Promise.resolve(false);
  }
}

export type SectionMenuTarget = {
  /** follow.set-pr-sections with this one edit (the page's path; set_pr_sections sends the same whole value). */ edit: (op: SectionOp) => void;
  /** Opens the section form on this field (Rename…, Edit filter…). */ form: (field: "name" | "filter") => void;
  /** The card's prefs key (`review`, `custom:billing`) and a custom section's own id. */ id: string; customId?: string;
};

/** A Pull requests section card's gear (invariant 375): the same runAction as a row's, each through follow.set-pr-sections. */
export function runSectionAction(item: Pick<RowMenuItem, "action" | "arg">, t: SectionMenuTarget, tr: Tr = english): Promise<boolean> {
  switch (item.action) {
    case "section_sort": return runAction({ label: tr("needsYou.rowActions.sort"), run: async () => t.edit({ op: "pref", id: t.id, patch: { sort: item.arg as SortKey } }), success: null });
    case "section_fold": return runAction({ label: item.arg === "open" ? tr("needsYou.rowActions.startOpen") : tr("needsYou.rowActions.startFolded"), run: async () => t.edit({ op: "pref", id: t.id, patch: { folded: item.arg !== "open" } }), success: null });
    case "section_hide": return runAction({ label: tr("needsYou.rowActions.hide"), run: async () => t.edit({ op: "pref", id: t.id, patch: { hidden: true } }), success: null });
    case "section_rename": return runAction({ label: tr("needsYou.rowActions.rename"), run: async () => t.form("name"), success: null });
    case "section_filter": return runAction({ label: tr("needsYou.rowActions.editFilter"), run: async () => t.form("filter"), success: null });
    case "section_move": return runAction({ label: item.arg === "-1" ? tr("needsYou.rowActions.moveUp") : tr("needsYou.rowActions.moveDown"), run: async () => t.edit({ op: "move", id: t.customId!, by: item.arg === "-1" ? -1 : 1 }), success: null });
    case "section_delete": return runAction({ label: tr("needsYou.rowActions.delete"), run: async () => t.edit({ op: "delete", id: t.customId! }), success: null });
    default: return Promise.resolve(false);
  }
}
