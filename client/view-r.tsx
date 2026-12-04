import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Platform, View } from "react-native";
import { Icon } from "@getpaseo/plugin/client/ui";
import { usePaseo, useRpc } from "@getpaseo/plugin/client";
import { Pressable, Text } from "./text";
import { ScrollView } from "./keyboard";
import { RichText } from "./rich-text";
import { Button, IconButton, focusRing, text, type Theme } from "./kit";
import { readable, runningColor, toneColor } from "./theme";
import { CardOpenContext, ShownCard } from "./shown-cards";
import { useCards, type ViewCard } from "./card-data";
import { useCardsOn } from "./display";
import { useFold } from "./fold";
import { useLinked, LinkedGlyph } from "./linked";
import { openLinkQuietly } from "./open-link";
import { QuestionBody } from "./questions";
import { PrDetail } from "./pr-sheet";
import { RecentSteps } from "./agent-card";
import { ReplyBox } from "./home";
import { NeedsYouList } from "./needs-you";
import { agentTreeRpc } from "../shared/contracts";
import { freshLabel, pointedCards, stableOrder, startsFolded } from "../shared/card-view";
import { ago, needsYou, prTone, stackOrder, type NeedItem } from "../shared/attention";
import { compactPrStatus, checksState } from "../shared/pr-status";
import { followUpObligations } from "../shared/follow-up";
import { workspaceNow, lowerLead } from "../shared/now";
import { ChipLine, useRowChipActions, type ChipRow } from "./row-chips";
import type { RowChip, RowChips } from "../shared/row-chips";
import { indexSections, needChips, needsCount, needsEntries, sectionSummary, stackRows, keyIntent, queuedWords, readerFor, rowSelect, viewAtRow, type IndexSection } from "../shared/view-r";
import { takeViewAt, useViewAt } from "./view-at";
import type { AgentTreeNode, InboxRow } from "../shared/inbox";
import type { Pr, Workspace } from "../shared/model";
import type { ViewPlace } from "./agent-card";

/**
 * The new workspace view (Display `enable_new_workspace_view`, beta; invariant 220): an index and a reader. A narrow
 * index lists everything in the workspace as one-line rows under today's section names; the reader shows the selected
 * row whole. Off, the view draws as it always did (client/panel.tsx); nothing here runs.
 *
 * - Index order (shared/view-r.ts `indexSections`): the goal, Needs you, Agents, Pull requests, Spec and linked,
 *   Tasks, Cards. On narrow surfaces (the side panel, a phone) the goal sits below Needs you. Every section folds from
 *   its header (click or Enter); folded, the header keeps its count and its most urgent state in words. Folds are
 *   remembered per device (`useFold`); Needs you starts open.
 * - Agents are a tree: an agent with subagents (Paseo's parentAgentId, the inbox row's `subagents`) has a folded
 *   "N subagents" row; opening it reads follow.agent-tree (the worker's directory snapshot, never a wake) and shows
 *   them nested, each with its state; any opens in the reader. That row only folds: the reader keeps what it shows.
 * - Pull requests: one row per stack ("Checkout retries · 4 PRs · 1 to fix") and one per PR outside a stack. A stack
 *   opens in the reader base to top; the section header's "All" opens every stack and lone PR, merged ones folded.
 * - The goal row opens the overview (the goal, what the work waits on, the main agent's last messages) at any time.
 * - Keys (web): j/k and ↑/↓ walk the rows; Enter or → moves into the reader; a–e pick a question's option, ⌘↵ sends;
 *   Esc or ← goes back to the index.
 * - Selecting is view state, never an action: every action in the reader is the same RPC and tool as before.
 */

type Open =
  | { kind: "need"; item: NeedItem } | { kind: "brief" } | { kind: "permissions" }
  | { kind: "card"; id: string; from?: Open } | { kind: "earlier" }
  | { kind: "pr"; key: string } | { kind: "stack"; stack: string } | { kind: "prs-all" }
  | { kind: "task"; id: string } | { kind: "tasks-done" }
  | { kind: "spec" } | { kind: "link"; key: string } | { kind: "links-all" }
  | { kind: "agent"; id: string; node?: AgentTreeNode } | { kind: "subagents"; id: string }
  | { kind: "overview" } | { kind: "list"; section: IndexSection };
type Row = { key: string; section: IndexSection; icon: string; color: string; title: string; meta?: string | null; metaColor?: string; open: Open; a11y?: string; muted?: boolean; depth?: number; expanded?: boolean;
  /** A Needs-you question's one-click chips (invariant 200, needChips): answer from the index; Read opens it in the reader. */
  chips?: RowChips | null };
type OnChip = (s: ChipRow, chip: RowChip) => void;

export const INDEX_W = (width: number) => width >= 1400 ? 320 : width >= 1100 ? 300 : 272;
const LINKS_SHOWN = 3;
const SECTION_LABEL: Record<IndexSection, string> = { goal: "", needs: "Needs you", prs: "Pull requests", cards: "Cards", tasks: "Tasks", links: "Spec and linked", agents: "Agents" };

export type ReaderParts = {
  /** The send queue and its repairs (MessagesCard). */
  messages: ReactNode;
  /** Pending permissions, Allow and Deny. */
  permissions: ReactNode;
  permissionCount: number;
  /** The main agent's open brief and its card. */
  brief: { title: string; card: ReactNode } | null;
  /** Spec and linked's sheet (edit the spec link and the linked items). */
  editLinks: () => void;
};

const openKey = (o: Open): string => o.kind === "need" ? `need:${o.item.key}` : o.kind === "card" ? `card:${o.id}` : o.kind === "pr" ? `pr:${o.key}` : o.kind === "stack" ? `stack:${o.stack}`
  : o.kind === "task" ? `task:${o.id}` : o.kind === "link" ? `link:${o.key}` : o.kind === "agent" ? `agent:${o.id}` : o.kind === "subagents" ? `subagents:${o.id}` : o.kind === "list" ? `list:${o.section}` : o.kind;

export function ViewR({ workspace: w, theme, compact, now, place, wide, width, header, top, rows, openAgent, browserReady, parts, jump }: {
  /** The header's "5 need you" / "1 to fix", pressed: select the first ask, or the first PR to fix. */
  jump?: { to: "needs" | "fix"; at: number } | null;
  workspace: Workspace; theme: Theme; compact: boolean; now: number; place: ViewPlace; wide: boolean; width: number;
  header: ReactNode; top?: ReactNode; rows: readonly InboxRow[]; openAgent?: (id: string) => void; browserReady: boolean; parts: ReaderParts;
}) {
  const c = theme.colors;
  const [openSubs, setOpenSubs] = useState<readonly string[]>([]);
  const index = useIndexRows(w, theme, now, rows, wide, parts, openSubs);
  const needs = index.rows.filter(r => r.section === "needs" && r.open.kind !== "overview");
  const [selKey, setSelKey] = useState<string | null>(null);
  const [opened, setOpened] = useState<Open | null>(null);
  const [narrowOpen, setNarrowOpen] = useState(false);
  // Prototype (proto/view-r-panel, renders only): the panel layout the harness picks (A rows, B grid, C tabs).
  const [proto] = useState(panelProto);
  const [pane, setPane] = useState<string | null>(null);
  const lastNeed = useRef(0);
  const readerRef = useRef<View>(null);
  const byKey = new Map(index.rows.map(r => [r.key, r]));
  let sel: Row | null = selKey ? byKey.get(selKey) ?? null : null;
  // The selected ask left the index (answered, merged, sent): the next ask in its place, else the overview.
  const gone = !!selKey && !sel && (opened?.kind === "need" || opened?.kind === "brief" || opened?.kind === "permissions");
  if (gone || (!selKey && wide && needs.length && !opened)) sel = needs[Math.min(lastNeed.current, needs.length - 1)] ?? null;
  // A "N subagents" row only folds: the reader keeps what it shows (readerFor, agents-as-a-tree).
  const open: Open = readerFor<Open>(sel?.open ?? null, gone ? null : opened, (a, b) => openKey(a) === openKey(b), { kind: "overview" });
  useEffect(() => { if (sel && sel.key !== selKey) setSelKey(sel.key); }, [sel?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  // A chip answers in place (the row holds "Sending … Undo" for the window); Read opens the row in the reader.
  // Through a ref, so a redraw never hands every chip line a new handler.
  const pickRef = useRef<(key: string) => void>(() => undefined);
  const onChip = useRowChipActions(null, useCallback((s: ChipRow) => pickRef.current(s.key), []));
  const toggleSubs = (id: string) => setOpenSubs(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  pickRef.current = key => { const r = byKey.get(key); if (r) pick(r); };
  const pick = (row: Row | null, o?: Open, how: "press" | "step" = "press") => {
    const does = rowSelect(row?.open.kind ?? "", how);
    if (row?.open.kind === "subagents") { if (does.fold) toggleSubs(row.open.id); if (does.select) { setOpened(open); setSelKey(row.key); } return; }
    if (row?.section === "needs") lastNeed.current = Math.max(0, needs.indexOf(row));
    setSelKey(row?.key ?? null); setOpened(o ?? row?.open ?? null); if (!wide) setNarrowOpen(true);
  };
  useEffect(() => {
    if (!jump) return;
    const fix = w.prs.find(p => p.snapshot?.state === "OPEN" && prTone(p) === "danger");
    const row = jump.to === "needs" ? needs[0] : fix ? index.rows.find(r => r.open.kind === "stack" && r.open.stack === fix.stack) ?? index.rows.find(r => r.open.kind === "pr" && r.open.key === fix.key) : null;
    if (row) pick(row, jump.to === "fix" && fix ? { kind: "pr", key: fix.key } : undefined);
  }, [jump?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  // A chat card's tap (invariant 195): its question's row, its card's row, or an Earlier card alone in the reader.
  // The cards' read can land after the view opens: an unlisted card shows alone and the target waits for its row.
  const viewAt = useViewAt(w.id);
  const viewAtKey = viewAt ? viewAtRow(viewAt.at, index.rows.map(r => r.key)) : null;
  useEffect(() => {
    if (!viewAt) return;
    const row = viewAtKey ? byKey.get(viewAtKey) ?? null : null;
    if (row) { pick(row); takeViewAt(w.id, viewAt); }
    else if (viewAt.at.kind === "card") pick(null, { kind: "card", id: viewAt.at.id });
  }, [viewAt, viewAtKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const at = sel ? index.rows.indexOf(sel) : -1;
  const step = (d: number) => { const next = index.rows[Math.max(0, Math.min(index.rows.length - 1, (at < 0 ? (d > 0 ? -1 : 0) : at) + d))]; if (next) pick(next, undefined, "step"); };
  // Keys (web): outside text fields. j/k and ↑/↓ walk the rows, Enter or → enter the reader, a–e pick an option,
  // ⌘↵ sends, Esc or ← go back to the index (shared/view-r.ts keyIntent).
  useEffect(() => {
    if (Platform.OS !== "web") return;
    type Key = { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; target: unknown; defaultPrevented?: boolean; preventDefault(): void };
    type El = { tagName?: string; isContentEditable?: boolean; closest?(q: string): El | null; querySelector?(q: string): El | null; querySelectorAll?(q: string): ArrayLike<El>; focus?(o?: { focusVisible?: boolean }): void; click?(): void; getAttribute?(n: string): string | null };
    const doc = (globalThis as { document?: { addEventListener(t: string, f: (e: Key) => void, capture?: boolean): void; removeEventListener(t: string, f: (e: Key) => void, capture?: boolean): void; activeElement?: El | null; querySelector?(q: string): El | null } }).document; if (!doc) return;
    const root = () => doc.querySelector?.(`[data-testid="follow-up-reader"]`) ?? null;
    const onRow = (el: El | null) => !!el?.closest?.(`[data-testid="follow-up-index"]`) && el?.getAttribute?.("aria-selected") != null;
    const intoReader = () => {
      if (!wide && !narrowOpen && sel) setNarrowOpen(true);
      // After the pick re-renders the reader: its first control, a question's first option before anything else.
      setTimeout(() => {
        const rr = root();
        const first = rr?.querySelector?.(`[role="radio"]`) ?? rr?.querySelector?.(`button, [role="button"], [role="link"], textarea, input`);
        first?.focus?.({ focusVisible: true }); // a key moved it: ring it as keyboard focus
      }, 60);
    };
    // Enter on an index row, read on the way down: the row's Pressable stops the key (its press selects the row), so
    // the bubbling listener below never sees it (keys-reach-the-reader).
    const down = (e: Key) => {
      if (e.key !== "Enter" || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      // A "N subagents" row folds its tree; it has nothing to read.
      const el = e.target as El | null;
      if (onRow(el) && el?.getAttribute?.("aria-expanded") == null) intoReader();
    };
    const on = (e: Key) => {
      if (e.defaultPrevented) return;
      const el = e.target as El | null;
      const typing = !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || !!el.isContentEditable);
      const inReader = !!el?.closest?.(`[data-testid="follow-up-reader"]`);
      const intent = keyIntent({ key: e.key, meta: e.metaKey, ctrl: e.ctrlKey, alt: e.altKey, shift: e.shiftKey, typing, inReader, narrowOpen: !wide && narrowOpen, question: open.kind === "need" && open.item.kind === "question" });
      if (!intent) return;
      const r = root();
      if (intent.kind === "step") { e.preventDefault(); step(intent.by); }
      else if (intent.kind === "enter") {
        // Only from an index row (its press selects it first) or from nothing focused; a section header's Enter folds.
        // A row's Enter never bubbles this far (its Pressable takes it as the press): `down` reads that one.
        const nothing = !el || el.tagName === "BODY";
        if (nothing) { e.preventDefault(); intoReader(); }
        else if (onRow(el) && e.key !== "Enter") intoReader();
      } else if (intent.kind === "option") {
        const radios = Array.from(r?.querySelectorAll?.(`[role="radio"]`) ?? []);
        const hit = radios.find(x => (x.getAttribute?.("aria-label") ?? "").startsWith(`${intent.letter}. `));
        if (hit) { e.preventDefault(); hit.click?.(); hit.focus?.({ focusVisible: true }); }
      } else if (intent.kind === "send") {
        const send = Array.from(r?.querySelectorAll?.(`[role="button"], button`) ?? []).find(x => /^Send/.test(x.getAttribute?.("aria-label") ?? ""));
        if (send?.click) { e.preventDefault(); send.click(); }
      } else if (intent.kind === "back") {
        e.preventDefault();
        if (!wide && narrowOpen) setNarrowOpen(false);
        else doc.querySelector?.(`[data-testid="follow-up-index"] [aria-selected="true"]`)?.focus?.();
      }
    };
    doc.addEventListener("keydown", down, true); doc.addEventListener("keydown", on);
    return () => { doc.removeEventListener("keydown", down, true); doc.removeEventListener("keydown", on); };
  });
  const advance = () => { const i = needs.findIndex(r => r.key === sel?.key); const next = needs[i + 1] ?? needs[i - 1] ?? null; lastNeed.current = Math.max(0, i); if (next) pick(next); else { setSelKey(null); setOpened({ kind: "overview" }); } };
  const sectionRows = sel ? index.rows.filter(r => r.section === sel!.section) : [];
  const reader = <View ref={readerRef} testID="follow-up-reader" style={{ flex: 1, minWidth: 0, minHeight: 0, backgroundColor: c.surface0 }}>
    <Reader key={sel?.key ?? openKey(open)} open={open} listRows={sec => protoRows(index, w, theme, sec)} workspace={w} theme={theme} compact={compact} now={now} place={place} wide={wide} rows={rows} cards={index.cards} linked={index.linked}
      openAgent={openAgent} browserReady={browserReady} parts={parts} onAnswered={advance} onPick={(o) => { const r = index.rows.find(x => openKey(x.open) === openKey(o)) ?? null; pick(r, o); }}
      nav={!wide ? { back: () => setNarrowOpen(false), prev: at > 0 ? () => step(-1) : null, next: at < index.rows.length - 1 ? () => step(1) : null, where: sel && SECTION_LABEL[sel.section] ? `${SECTION_LABEL[sel.section]} · ${sectionRows.indexOf(sel) + 1} of ${sectionRows.length}` : open.kind === "list" ? `${SECTION_LABEL[open.section]} · all` : open.kind === "prs-all" ? "Pull requests · all" : "Overview" } : null}
      position={sel?.section === "needs" && needs.length > 1 && needs.includes(sel) ? { at: needs.indexOf(sel) + 1, of: needs.length, prev: needs.indexOf(sel) > 0 ? () => pick(needs[needs.indexOf(sel!) - 1]!) : null, next: needs.indexOf(sel) < needs.length - 1 ? () => pick(needs[needs.indexOf(sel!) + 1]!) : null } : null} />
  </View>;
  const protoBody = proto ? <ProtoBody proto={proto} index={index} w={w} theme={theme} compact={compact} wide={wide} selected={sel?.key ?? null} pane={pane} setPane={setPane}
    onPick={r => pick(r)} openOpen={o => pick(null, o)} editLinks={parts.editLinks} openAgent={openAgent} /> : null;
  const list = <IndexList index={index} selected={sel?.key ?? null} theme={theme} compact={compact} onPick={r => pick(r)} wide={wide} openAll={() => pick(null, { kind: "prs-all" })} onChip={onChip} />;
  if (wide) return <View testID="follow-up-view-r" style={{ flex: 1, minHeight: 0 }}>
    {place !== "panel" && top}
    {header}
    <View style={{ flex: 1, minHeight: 0, flexDirection: "row" }}>
      <View testID="follow-up-index" style={{ width: INDEX_W(width), flexShrink: 0, borderRightWidth: 1, borderRightColor: c.border, backgroundColor: c.surface0 }}>
        {protoBody ?? <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 16 }}>{list}</ScrollView>}
      </View>
      {reader}
    </View>
  </View>;
  if (protoBody) return <View testID="follow-up-view-r" style={{ flex: 1, minHeight: 0 }}>
    {(!compact || place !== "panel") && top}
    {narrowOpen ? <View style={{ flex: 1, minHeight: 0 }}>{header}{reader}</View>
      : <View style={{ flex: 1, minHeight: 0 }}>{header}<View testID="follow-up-index" style={{ flex: 1, minHeight: 0 }}>{protoBody}</View></View>}
  </View>;
  return <View testID="follow-up-view-r" style={{ flex: 1, minHeight: 0 }}>
    {(!compact || place !== "panel") && top}
    {narrowOpen ? <View style={{ flex: 1, minHeight: 0 }}>{header}{reader}</View>
      : <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 24 }}><View testID="follow-up-index">{header}{list}</View></ScrollView>}
  </View>;
}

/** An agent's subagents, read when its "N subagents" row is open (follow.agent-tree; never a wake). */
function useAgentTrees(ids: readonly string[]) {
  const read = useRpc(agentTreeRpc);
  const [trees, setTrees] = useState<Record<string, { nodes: AgentTreeNode[]; more: number } | "loading" | "error">>({});
  const key = ids.join(",");
  useEffect(() => {
    let live = true;
    for (const id of ids) {
      setTrees(prev => prev[id] && prev[id] !== "error" ? prev : { ...prev, [id]: "loading" });
      read({ agentId: id }).then(t => { if (live) setTrees(prev => ({ ...prev, [id]: t })); }, () => { if (live) setTrees(prev => ({ ...prev, [id]: "error" })); });
    }
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return trees;
}

/** Every row of the index, in the fixed section order. */
function useIndexRows(w: Workspace, theme: Theme, now: number, inboxRows: readonly InboxRow[], wide: boolean, parts: ReaderParts, openSubs: readonly string[]) {
  const c = theme.colors;
  const on = useCardsOn();
  const data = useCards(w.id, on ? w.shownCards : undefined, on);
  const linked = useLinked(w.id);
  const trees = useAgentTrees(openSubs);
  const order = useRef<string[] | null>(null);
  const asked = useMemo(() => pointedCards(w.questions), [w.questions]);
  const out: Row[] = [];
  // The goal: what the workspace is for; it opens the overview at any time.
  if (w.goal?.trim()) out.push({ key: "goal", section: "goal", icon: "Target", color: c.foregroundMuted, title: w.goal.trim(), muted: true, open: { kind: "overview" }, a11y: `Goal: ${w.goal.trim()}. Opens the overview` });
  // Needs you: pending permissions, the main agent's open brief, then one row per item in Needs you's own order.
  // One row per needsEntries entry (invariant 224, one-needs-you-count): every Needs-you number counts these rows.
  const entries = needsEntries(needsYou(w, now), { permissions: parts.permissionCount, brief: !!parts.brief });
  const glyph = (n: NeedItem): [string, string] => n.kind === "question" ? ["MessageCircleQuestion", c.statusWarning] : n.kind === "merge" ? ["GitMerge", readable(c.statusSuccess, c)]
    : n.kind === "send" ? ["Wrench", c.statusDanger] : n.kind === "reviewers" ? ["Users", c.statusWarning] : ["CircleAlert", c.statusWarning];
  for (const e of entries) {
    if (e.kind === "permissions") { out.push({ key: "permissions", section: "needs", icon: "ShieldQuestion", color: c.statusWarning, title: e.count === 1 ? "An agent asks to run a tool" : `${e.count} agents ask to run a tool`, meta: "allow or deny", open: { kind: "permissions" } }); continue; }
    if (e.kind === "brief") { out.push({ key: "brief", section: "needs", icon: "MessageCircleQuestion", color: c.statusWarning, title: parts.brief!.title, open: { kind: "brief" } }); continue; }
    const n = e.item;
    const [icon, color] = glyph(n);
    // A send names the PRs its repairs are about, so "1 to fix" and "2 repairs" can be told apart.
    const batch = n.kind === "send" ? w.batches.find(b => b.id === n.batchId) : null;
    const about = batch ? [...new Set(batch.tasks.map(t => t.target.includes("#") ? `#${t.target.split("#").pop()}` : null).filter(Boolean))].join(", ") : "";
    const title = n.kind === "send" ? `Send ${n.what}${about ? ` · ${about}` : ""}` : n.title;
    const meta = n.kind === "question" ? (n.state === "stopped" ? "stopped" : null) : n.kind === "merge" ? (title.includes(`#${n.number}`) ? null : `#${n.number}`) : n.kind === "send" ? (w.enable_auto_sends ? "auto" : null) : null;
    out.push({ key: `need:${n.key}`, section: "needs", icon, color, title, meta, metaColor: n.kind === "question" && n.state === "stopped" ? readable(c.statusWarning, c) : undefined, open: { kind: "need", item: n }, chips: needChips(e, w) });
  }
  // Agents: one row each, main first, with what it is doing now; its subagents fold under it as a tree.
  const byAgent = new Map(inboxRows.map(r => [r.agentId, r]));
  for (const n of workspaceNow(w, inboxRows, now).filter(n => n.role === "main" || n.state.kind !== "closed")) {
    const who = n.role === "main" ? "Main agent" : byAgent.get(n.agentId)?.title?.trim() || w.taskAgents?.[n.agentId]?.title?.trim() || "Another agent";
    const running = n.state.kind === "working" || n.state.kind === "compacting";
    out.push({ key: `agent:${n.agentId}`, section: "agents", icon: running ? "LoaderCircle" : "Bot", color: running ? runningColor(c) : c.foregroundMuted, title: who,
      meta: (n.work?.text && n.work.text !== who ? n.work.text : null) ?? (n.state.text ? lowerLead(n.state.text) : null), open: { kind: "agent", id: n.agentId } });
    const subs = byAgent.get(n.agentId)?.subagents ?? 0;
    if (!subs) continue;
    const expanded = openSubs.includes(n.agentId);
    const tree = trees[n.agentId];
    out.push({ key: `subagents:${n.agentId}`, section: "agents", icon: expanded ? "ChevronDown" : "ChevronRight", color: c.foregroundMuted, title: `${subs} subagent${subs === 1 ? "" : "s"}`, depth: 1, expanded,
      meta: expanded && tree === "loading" ? "loading" : expanded && tree === "error" ? "couldn't load" : null, open: { kind: "subagents", id: n.agentId }, a11y: `${subs} subagent${subs === 1 ? "" : "s"} of ${who}` });
    if (expanded && tree && typeof tree === "object") {
      for (const node of tree.nodes) {
        const busy = node.status === "running" || node.status === "initializing";
        out.push({ key: `agent:${node.agentId}`, section: "agents", icon: busy ? "LoaderCircle" : "Bot", color: busy ? runningColor(c) : c.foregroundMuted, title: node.title ?? "Subagent", depth: node.depth + 1,
          meta: nodeLine(node, now), open: { kind: "agent", id: node.agentId, node } });
      }
      if (tree.more) out.push({ key: `subagents-more:${n.agentId}`, section: "agents", icon: "Ellipsis", color: c.foregroundMuted, title: `${tree.more} more`, depth: 2, open: { kind: "agent", id: n.agentId } });
    }
  }
  // Pull requests: one row per stack, one per PR outside a stack (shared/view-r.ts stackRows).
  for (const s of stackRows(w.prs)) {
    if (s.kind === "lone") {
      const p = s.pr; const tone = prTone(p); const st = prWord(compactPrStatus(p).label);
      out.push({ key: `pr:${p.key}`, section: "prs", icon: tone === "merged" ? "GitMerge" : tone === "draft" ? "GitPullRequestDraft" : "GitPullRequest", color: toneColor(c, tone), title: p.snapshot?.title ?? `#${p.number}`,
        meta: st, metaColor: tone === "danger" || tone === "warning" || tone === "approved" ? toneColor(c, tone) : undefined, a11y: `#${p.number} ${p.snapshot?.title ?? ""}, ${st}`, open: { kind: "pr", key: p.key } });
    } else {
      const tone = s.worst;
      out.push({ key: `stack:${s.stack}`, section: "prs", icon: "Layers", color: toneColor(c, tone), title: s.stack, meta: s.words, metaColor: tone === "danger" || tone === "warning" ? toneColor(c, tone) : undefined,
        a11y: `Stack ${s.stack}, ${s.words}`, open: { kind: "stack", stack: s.stack } });
    }
  }
  // Spec and linked: the spec, then three linked items, then "N more".
  if (w.spec?.url) out.push({ key: "spec", section: "links", icon: "FileText", color: c.foreground, title: w.spec.title || "Spec", meta: "spec", open: { kind: "spec" } });
  const items = (linked.data?.items ?? []).filter(i => !(w.spec?.url && i.url === w.spec.url) && i.origin !== "spec");
  for (const i of items.slice(0, LINKS_SHOWN)) out.push({ key: `link:${i.key}`, section: "links", icon: `kind:${i.kind}`, color: c.foregroundMuted, title: i.title ?? i.key, open: { kind: "link", key: i.key } });
  if (items.length > LINKS_SHOWN) out.push({ key: "links-all", section: "links", icon: "Ellipsis", color: c.foregroundMuted, title: `${items.length - LINKS_SHOWN} more`, open: { kind: "links-all" } });
  // Tasks: the open ones a row each; done ones fold into one row.
  const tasks = followUpObligations(w);
  const doneTasks = tasks.filter(o => o.status === "done" || o.status === "waived");
  for (const o of tasks.filter(o => !doneTasks.includes(o))) {
    const after = o.afterPrs.map(k => `#${k.split("#").pop()}`).join(", ");
    out.push({ key: `task:${o.id}`, section: "tasks", icon: o.status === "blocked" ? "CircleAlert" : "Circle", color: o.status === "blocked" ? c.statusWarning : c.foregroundMuted, title: o.title, meta: after ? `after ${after}` : statusWord(o.status).toLowerCase(), open: { kind: "task", id: o.id } });
  }
  if (doneTasks.length) out.push({ key: "tasks-done", section: "tasks", icon: "CircleCheck", color: readable(c.statusSuccess, c), title: `${doneTasks.length} done`, open: { kind: "tasks-done" } });
  // Cards: the current ones a line each (the existing card rules: an old card starts folded), older ones in one Earlier row.
  let cards: { current: ViewCard[]; earlier: ViewCard[]; byId: Map<string, ViewCard> } = { current: [], earlier: [], byId: new Map() };
  if (on && data.cards.length) {
    order.current = stableOrder(order.current, data.cards);
    const rank = new Map(order.current.map((id, i) => [id, i]));
    const sorted = [...data.cards].sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));
    const earlier = sorted.filter(x => !asked.has(x.id) && startsFolded(x, now));
    cards = { byId: new Map(data.cards.map(x => [x.id, x])), current: sorted.filter(x => !earlier.includes(x)), earlier };
    for (const card of cards.current) out.push({ key: `card:${card.id}`, section: "cards", icon: cardGlyph(card), color: c.foregroundMuted, title: card.title,
      meta: card.freshness.kind === "live" ? "live" : freshLabel(card.freshness.kind, card.freshness.label, card.updatedAt, now).replace(/^Updated /, ""), metaColor: card.freshness.kind === "live" ? readable(c.statusSuccess, c) : undefined, open: { kind: "card", id: card.id } });
    if (cards.earlier.length) out.push({ key: "earlier", section: "cards", icon: "History", color: c.foregroundMuted, title: "Earlier", meta: String(cards.earlier.length), open: { kind: "earlier" } });
  }
  const sections = indexSections(wide);
  const rank = (r: Row) => sections.indexOf(r.section);
  const sorted = out.map((r, i) => [r, i] as const).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(x => x[0]);
  // Prototype (D's empty Needs you): the workspace's latest activity, for "last activity 2h ago".
  const lastAt = inboxRows.filter(r => r.workspaceId === w.id).map(r => r.lastActivityAt ?? "").sort().pop() || null;
  return { now, lastAt, all: sorted, rows: sorted, cards, linked: items, sections, summary: (s: IndexSection) => sectionSummary(s, w, now, { rows: inboxRows, cards: cards.current, links: items.length + (w.spec?.url ? 1 : 0), needs: needsYou(w, now), permissions: parts.permissionCount, brief: !!parts.brief, tasks }) };
}

type Index = ReturnType<typeof useIndexRows>;

/** The index: the sections in order, each folding from its header; a folded one is left out of j/k too. */
function IndexList({ index, selected, theme, compact, onPick, wide, openAll, onChip }: { index: Index; selected: string | null; theme: Theme; compact: boolean; onPick: (r: Row) => void; wide: boolean; openAll: () => void; onChip: OnChip }) {
  return <View accessibilityRole="list" style={{ paddingTop: wide ? 4 : 0 }}>
    {index.sections.map(s => <IndexSectionBlock key={s} section={s} index={index} selected={selected} theme={theme} compact={compact} onPick={onPick} wide={wide} openAll={openAll} onChip={onChip} />)}
  </View>;
}

function IndexSectionBlock({ section: s, index, selected, theme, compact, onPick, wide, openAll, onChip }: { section: IndexSection; index: Index; selected: string | null; theme: Theme; compact: boolean; onPick: (r: Row) => void; wide: boolean; openAll: () => void; onChip: OnChip }) {
  const c = theme.colors; const t = text(c, compact);
  // Remembered per device (invariant 132's one fold); Needs you starts open, as every section does.
  const fold = useFold(`view-r.${s}`, true);
  const rows = index.rows.filter(r => r.section === s);
  if (!rows.length && s !== "needs") return null;
  const label = SECTION_LABEL[s];
  const sum = label ? index.summary(s) : null;
  const pad = compact ? 16 : 14;
  return <View style={{ marginTop: s === "goal" ? (compact ? 8 : 6) : compact ? 14 : 10 }}>
    {!!label && <View style={{ flexDirection: "row", alignItems: "center" }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: fold.open }} aria-expanded={fold.open} accessibilityLabel={`${label}${sum ? `, ${sum.count}${sum.state ? `, ${sum.state}` : ""}` : ""}`} onPress={fold.toggle}
        style={state => ({ ...focusRing((state as { focused?: boolean }).focused, c, true), flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 6, paddingLeft: pad, paddingRight: 8, minHeight: compact ? 40 : 26, borderRadius: 6,
          backgroundColor: (state as { hovered?: boolean }).hovered ? c.surface1 : "transparent" })}>
        <Icon name={fold.open ? "ChevronDown" : "ChevronRight"} size={12} color={c.foregroundMuted} />
        <Text accessibilityRole="header" style={t.section}>{label}</Text>
        {!!sum?.count && <Text style={[t.section, { color: s === "needs" ? readable(c.statusWarning, c) : c.foregroundMuted }]}>{sum.count}</Text>}
        {/* Folded, the header still says the most urgent thing in it. */}
        {!fold.open && !!sum?.state && <Text numberOfLines={1} style={[t.small, { flexShrink: 1, color: sum.tone === "danger" ? c.statusDanger : sum.tone === "warning" ? readable(c.statusWarning, c) : c.foregroundMuted }]}>{sum.state}</Text>}
      </Pressable>
      {s === "prs" && fold.open && <Pressable accessibilityRole="button" accessibilityLabel="All pull requests, in the reader" onPress={openAll}
        style={state => ({ ...focusRing((state as { focused?: boolean }).focused, c, true), paddingHorizontal: 8, minHeight: compact ? 40 : 26, justifyContent: "center", borderRadius: 6, marginRight: compact ? 8 : 6, backgroundColor: (state as { hovered?: boolean }).hovered ? c.surface1 : "transparent" })}>
        <Text style={[t.small, { color: c.foreground }]}>All</Text>
      </Pressable>}
    </View>}
    {fold.open && !rows.length && <Text style={[t.meta, { paddingHorizontal: pad, paddingVertical: 6 }]}>Nothing needs you right now</Text>}
    {fold.open && rows.map(r => <IndexRow key={r.key} row={r} selected={selected === r.key} theme={theme} compact={compact} lines={r.muted || (!wide && r.section === "needs") ? 2 : 1} onPress={() => onPick(r)} onChip={onChip} />)}
  </View>;
}

function RowGlyph({ icon, color, size, theme }: { icon: string; color: string; size: number; theme: Theme }) {
  if (icon.startsWith("kind:")) return <LinkedGlyph glyph={{ type: "kind", kind: icon.slice(5) as never }} colors={theme.colors} size={size} />;
  return <Icon name={icon} size={size} color={color} />;
}

function IndexRow({ row: r, selected, theme, compact, lines = 1, onPress, onChip }: { row: Row; selected: boolean; theme: Theme; compact: boolean; lines?: number; onPress: () => void; onChip?: OnChip }) {
  const c = theme.colors;
  const indent = (r.depth ?? 0) * 14;
  // One per question, so the held line keys on the row (workspaceId null), never on the workspace.
  const chipRow = useMemo<ChipRow | null>(() => r.chips && onChip ? { key: r.key, workspaceId: null, chips: r.chips } : null, [r.key, r.chips, onChip]);
  const shownLines = chipRow ? Math.max(lines, 2) : lines;
  return <Pressable accessibilityRole="button" accessibilityState={{ selected, ...(r.expanded !== undefined ? { expanded: r.expanded } : {}) }} aria-selected={selected} accessibilityLabel={r.a11y ?? [r.title, r.meta].filter(Boolean).join(", ")} onPress={onPress}
    style={state => ({ ...focusRing((state as { focused?: boolean }).focused, c, true), flexDirection: "row", alignItems: shownLines > 1 ? "flex-start" : "center", gap: 9, marginHorizontal: compact ? 8 : 6, paddingLeft: 8 + indent, paddingRight: 8,
      paddingVertical: shownLines > 1 ? (compact ? 10 : 6) : 0, minHeight: compact ? 44 : 30, borderRadius: 6, backgroundColor: selected ? c.surface2 : state.pressed ? c.surface2 : (state as { hovered?: boolean }).hovered ? c.surface1 : "transparent" })}>
    {/* A subagent's tree line: a thin rule down the left, so the nesting reads without a box. */}
    {!!r.depth && <View style={{ position: "absolute", left: 8 + indent - 8, top: 0, bottom: 0, width: 1, backgroundColor: c.border }} />}
    <View style={{ width: 16, alignItems: "center", paddingTop: shownLines > 1 ? (compact ? 3 : 2) : 0 }}><RowGlyph icon={r.icon} color={r.color} size={14} theme={theme} /></View>
    {chipRow ? <View style={{ flex: 1, minWidth: 0 }}>
      <RichText plain numberOfLines={lines} style={{ color: c.foreground, fontSize: compact ? 15 : 13, lineHeight: compact ? 20 : 18, fontWeight: selected ? "600" : "400" }}>{r.title}</RichText>
      <ChipLine s={chipRow} theme={theme} layout={compact ? "touch" : "dense"} onChip={onChip!} top={compact ? 8 : 5} />
    </View>
    : <RichText plain numberOfLines={lines} style={{ flex: 1, minWidth: 0, color: r.muted || r.open.kind === "subagents" ? c.foregroundMuted : c.foreground, fontSize: compact ? 15 : 13, lineHeight: compact ? 20 : 18, fontWeight: selected ? "600" : "400" }}>{r.title}</RichText>}
    {!!r.meta && <Text numberOfLines={1} style={{ flexShrink: 0, maxWidth: "46%", color: r.metaColor ?? c.foregroundMuted, fontSize: compact ? 13 : 12, lineHeight: 16, fontVariant: ["tabular-nums"] }}>{r.meta}</Text>}
  </Pressable>;
}

function Reader({ listRows, open, workspace: w, theme, compact, now, place, wide, rows, cards, linked, openAgent, browserReady, parts, onAnswered, onPick, nav, position }: {
  listRows: (s: IndexSection) => Row[];
  open: Open; workspace: Workspace; theme: Theme; compact: boolean; now: number; place: ViewPlace; wide: boolean; rows: readonly InboxRow[];
  cards: Index["cards"]; linked: Index["linked"]; openAgent?: (id: string) => void; browserReady: boolean; parts: ReaderParts;
  onAnswered: () => void; onPick: (o: Open) => void;
  nav: { back: () => void; prev: (() => void) | null; next: (() => void) | null; where: string } | null;
  position: { at: number; of: number; prev: (() => void) | null; next: (() => void) | null } | null;
}) {
  const c = theme.colors; const t = text(c, compact);
  const paseo = usePaseo();
  const pad = compact ? 16 : 28;
  const beside = place === "panel";
  const [replying, setReplying] = useState(false);
  const bigTitle = compact ? t.title : { color: c.foreground, fontSize: 18, lineHeight: 25, fontWeight: "600" as const };
  // The reply box under agent, PR and card items; never under a question (one text box at a time), never beside the chat.
  const reply = (agentId: string, about: string | null, name = "the main agent") => beside ? null : <View style={{ marginTop: 20, marginHorizontal: -14 }}>
    <ReplyBox theme={theme} compact={compact} agentName={name} hint={null} placeholder={`Reply to ${name}`} target={{ kind: "agent", agentId }} docked={false}
      onSend={async (words, images) => { await paseo.agents.ref(agentId).send(about ? `About ${about}: ${words}` : words, images?.length ? { images } : undefined); }} />
  </View>;
  const head = (icon: string, color: string, title: string, meta?: ReactNode) => <View style={{ gap: 4, marginBottom: 14 }}>
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
      <View style={{ paddingTop: compact ? 4 : 3 }}><RowGlyph icon={icon} color={color} size={16} theme={theme} /></View>
      <RichText plain style={[bigTitle, { flex: 1, minWidth: 0 }]}>{title}</RichText>
      {position && !nav && <View style={{ flexDirection: "row", alignItems: "center", gap: 2, flexShrink: 0 }}>
        <Text style={[t.meta, { marginRight: 4 }]}>{position.at} of {position.of}</Text>
        <IconButton icon="ChevronUp" label="Previous" tooltip disabled={!position.prev} onPress={() => position.prev?.()} theme={theme} compact={compact} />
        <IconButton icon="ChevronDown" label="Next" tooltip disabled={!position.next} onPress={() => position.next?.()} theme={theme} compact={compact} />
      </View>}
    </View>
    {meta ? <View style={{ paddingLeft: 26 }}>{typeof meta === "string" ? <Text style={t.meta}>{meta}</Text> : meta}</View> : null}
  </View>;
  let body: ReactNode = null;
  switch (open.kind) {
    case "need": {
      const n = open.item;
      if (n.kind === "question") {
        const q = (w.questions ?? []).find(x => x.id === n.questionId);
        body = q ? <>{head("MessageCircleQuestion", c.statusWarning, `${q.id} · ${q.title}`)}
          <CardOpenContext.Provider value={id => onPick({ kind: "card", id, from: open })}>
            <QuestionBody key={q.id} workspace={w} question={q} theme={theme} compact={compact} now={now} openAgent={openAgent} onAnswered={onAnswered} dismissAt="foot"
              split={wide} footSticky={!wide} footExtra={wide ? null : <View style={{ gap: 8 }}>
                {/* Later leaves it in Needs you and opens the next ask; Reply writes to the agent that asked. */}
                <View style={{ flexDirection: "row", gap: 8 }}>
                  {position?.next && <View style={{ flex: 1 }}><Button theme={theme} compact={compact} grow kind="ghost" icon="ArrowRight" title="Later" accessibilityLabel={`Leave ${q.id} for later and open the next ask`} onPress={() => position.next?.()} /></View>}
                  {!beside && <View style={{ flex: 1 }}><Button theme={theme} compact={compact} grow kind="ghost" icon="Reply" title="Reply" accessibilityLabel={`Reply to the agent that asked ${q.id}`} onPress={() => setReplying(v => !v)} /></View>}
                </View>
                {replying && reply(q.askedBy ?? w.mainAgentId, q.id, q.askedBy && q.askedBy !== w.mainAgentId ? "the agent" : "the main agent")}
              </View>} />
          </CardOpenContext.Provider>
        </> : null;
      } else if (n.kind === "merge" || n.kind === "reviewers") {
        body = <>{head(n.kind === "merge" ? "GitMerge" : "Users", n.kind === "merge" ? readable(c.statusSuccess, c) : c.statusWarning, n.title, n.detail)}
          <PrDetail workspace={w} prKey={n.prKey} intent={n.kind === "merge" ? "merge" : "reviewers"} theme={theme} compact={compact} browserReady={browserReady} />
          {reply(w.mainAgentId, `#${n.number}`)}</>;
      } else if (n.kind === "send") {
        body = <>{head("Wrench", c.statusDanger, `Send ${n.what}`, n.blocker ?? (w.enable_auto_sends ? "Auto-send is on: it goes when the main agent is idle." : "Auto-send is off: it waits for your Send."))}
          <View style={{ marginHorizontal: compact ? -16 : -12 }}>{parts.messages}</View>
          {failingPrs(w).map(p => <View key={p.key} style={{ marginTop: 18, paddingTop: 16, borderTopWidth: 1, borderTopColor: c.border }}>
            <PrDetail workspace={w} prKey={p.key} intent={null} theme={theme} compact={compact} browserReady={browserReady} />
          </View>)}</>;
      } else {
        // Every other ask (a hold, a retry, a stuck run, a check…) is Needs you's own row, with its own actions.
        body = <View style={{ marginHorizontal: compact ? -16 : -12 }}><NeedsYouList workspace={w} theme={theme} compact={compact} now={now} rows={[n]} actions={{ openAgent, openPr: key => onPick({ kind: "pr", key }), openQuestion: () => undefined }} /></View>;
      }
      break;
    }
    case "brief": body = parts.brief ? <>{head("MessageCircleQuestion", c.statusWarning, parts.brief.title)}<View style={{ marginHorizontal: compact ? -16 : -12 }}>{parts.brief.card}</View></> : null; break;
    case "permissions": body = <>{head("ShieldQuestion", c.statusWarning, "Allow or deny", "An agent waits for your answer before it runs the tool.")}<View style={{ marginHorizontal: compact ? -16 : -12 }}>{parts.permissions}</View></>; break;
    case "pr": {
      const p = w.prs.find(x => x.key === open.key);
      body = p ? <>
        <PrDetail workspace={w} prKey={p.key} intent={null} theme={theme} compact={compact} browserReady={browserReady} />
        {repairing(p) && <PrRepairs w={w} prKey={p.key} now={now} theme={theme} compact={compact} onPick={onPick} />}
      </> : <Text style={t.meta}>This PR is no longer tracked here.</Text>;
      break;
    }
    case "stack": {
      const prs = stackOrder(w.prs.filter(p => p.stack === open.stack));
      body = <>{head("Layers", c.foreground, open.stack, `${prs.length} PRs, base to top`)}<StackLadder w={w} prs={prs} now={now} theme={theme} compact={compact} onPick={onPick} /></>;
      break;
    }
    case "prs-all": {
      const groups = stackRows(w.prs);
      body = <>{head("GitPullRequest", c.foreground, "All pull requests", allWords(w.prs.length, groups))}
        {groups.map(g => <View key={g.kind === "lone" ? g.pr.key : g.stack} style={{ marginBottom: 18 }}>
          {g.kind === "stack" ? <AllStack w={w} stack={g.stack} words={g.words} now={now} theme={theme} compact={compact} onPick={onPick} />
            : <StackLadder w={w} prs={[g.pr]} now={now} theme={theme} compact={compact} onPick={onPick} />}
        </View>)}</>;
      break;
    }
    case "card": case "earlier": {
      if (open.kind === "earlier") {
        body = <>{head("History", c.foregroundMuted, "Earlier", "Older cards. Open one to read it whole.")}
          {cards.earlier.map(x => <Pressable key={x.id} accessibilityRole="button" onPress={() => onPick({ kind: "card", id: x.id })}
            style={s => ({ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, paddingHorizontal: 8, borderRadius: 6, backgroundColor: (s as { hovered?: boolean }).hovered ? c.surface1 : "transparent" })}>
            <Icon name={cardGlyph(x)} size={14} color={c.foregroundMuted} />
            <View style={{ flex: 1, minWidth: 0 }}><RichText plain numberOfLines={1} style={t.label}>{x.title}</RichText>{!!x.summary && <RichText plain numberOfLines={1} style={t.small}>{x.summary}</RichText>}</View>
            <Text style={t.small}>{ago(x.updatedAt, now)}</Text>
          </Pressable>)}</>;
        break;
      }
      const card = cards.byId.get(open.id);
      const from = open.from?.kind === "need" && open.from.item.kind === "question" ? open.from : null;
      body = card ? <>
        {from && <BackTo label={`Back to ${from.item.kind === "question" ? from.item.questionId : "the ask"}`} theme={theme} compact={compact} onPress={() => onPick(from)} />}
        <View style={{ marginHorizontal: compact ? -16 : 0 }}><ShownCard card={card} workspace={w} theme={theme} compact={compact} now={now} place="large" openQuestion={id => { const it = needsYou(w, now).find(x => x.kind === "question" && x.questionId === id); if (it) onPick({ kind: "need", item: it }); }} /></View>
        {reply(card.by, `"${card.title}"`, card.by === w.mainAgentId ? "the main agent" : card.byTitle?.trim() || "the agent")}
      </> : <Text style={t.meta}>This card is no longer shown.</Text>;
      break;
    }
    case "task": case "tasks-done": {
      const tasks = followUpObligations(w).filter(o => open.kind === "task" ? o.id === open.id : o.status === "done" || o.status === "waived");
      body = <>{open.kind === "tasks-done" && head("CircleCheck", readable(c.statusSuccess, c), "Done tasks")}
        {tasks.map(o => <View key={o.id} style={{ marginBottom: 16 }}>
          {open.kind === "task" ? head(o.status === "blocked" ? "CircleAlert" : "Circle", c.foregroundMuted, o.title, [statusWord(o.status), o.afterPrs.length ? `after ${o.afterPrs.map(k => `#${k.split("#").pop()}`).join(", ")} merges` : null].filter(Boolean).join(" · "))
            : <RichText plain style={t.label}>{o.title}</RichText>}
          {!!o.evidence && <RichText selectable style={[t.body, { color: c.foregroundMuted, paddingLeft: open.kind === "task" ? 26 : 0 }]}>{o.evidence}</RichText>}
        </View>)}</>;
      break;
    }
    case "spec": case "link": case "links-all": {
      const shown = open.kind === "link" ? linked.filter(i => i.key === open.key) : linked;
      body = <>{head(open.kind === "spec" ? "FileText" : "Link", c.foreground, open.kind === "spec" ? w.spec?.title || "Spec" : open.kind === "link" ? shown[0]?.title ?? "Linked" : "Spec and linked")}
        {(open.kind !== "link") && w.spec?.url && <LinkLine theme={theme} compact={compact} icon="FileText" title={w.spec.title || "Spec"} url={w.spec.url} onPress={() => w.spec?.url && openLinkQuietly(w.spec.url, { workspaceId: w.id })} />}
        {(open.kind !== "spec" ? shown : []).map(i => <LinkLine key={i.key} theme={theme} compact={compact} glyph={`kind:${i.kind}`} title={i.title ?? i.key} url={i.url ?? i.key} onPress={() => i.url && openLinkQuietly(i.url, { workspaceId: w.id })} />)}
        <View style={{ flexDirection: "row", marginTop: 12 }}><Button theme={theme} compact={compact} kind="ghost" icon="Pencil" title="Edit spec and linked" onPress={parts.editLinks} /></View></>;
      break;
    }
    case "agent": case "subagents": {
      const id = open.id;
      const n = workspaceNow(w, rows, now).find(x => x.agentId === id);
      const node = open.kind === "agent" ? open.node : undefined;
      const main = id === w.mainAgentId;
      const who = main ? "Main agent" : node?.title ?? rows.find(r => r.agentId === id)?.title?.trim() ?? w.taskAgents?.[id]?.title?.trim() ?? "Agent";
      const busy = n ? n.state.kind === "working" : node?.status === "running";
      body = <>{head(busy ? "LoaderCircle" : "Bot", busy ? runningColor(c) : c.foregroundMuted, who, node ? nodeLine(node, now) : [n?.work?.text === who ? null : n?.work?.text, n?.state.text ? lowerLead(n.state.text) : null].filter(Boolean).join(" · "))}
        <View style={{ marginHorizontal: compact ? -16 : -12 }}>
          <RecentSteps agentId={id} name={main ? "the main agent" : who} theme={theme} compact={compact} steps={wide ? 18 : 10} place={place} reply={!beside} prs={w.prs} openAgent={openAgent} />
        </View></>;
      break;
    }
    case "list": {
      // Prototype: a section's whole list ("N more"), each row opening its item.
      const all = listRows(open.section);
      body = <>{head("List", c.foreground, SECTION_LABEL[open.section] || "All", `${all.filter(r => !r.key.startsWith("more:")).length} in all`)}
        <View style={{ marginHorizontal: compact ? -8 : -6 }}>{all.map(r => <IndexRow key={r.key} row={r} selected={false} theme={theme} compact={compact} lines={r.section === "needs" ? 2 : 1} onPress={() => onPick(r.open)} />)}</View></>;
      break;
    }
    case "overview": {
      // The goal, what the work waits on, and the main agent's last words; reachable at any time from the goal row.
      const main = workspaceNow(w, rows, now).find(n => n.role === "main");
      const waiting = needsCount(needsYou(w, now), { permissions: parts.permissionCount, brief: !!parts.brief });
      const live = w.batches.filter(b => b.state === "pending" || b.state === "sending" || b.state === "sent" || b.state === "uncertain");
      const waits = w.prs.filter(p => p.snapshot?.state === "OPEN" && prTone(p) !== "approved").map(p => {
        const tone = prTone(p); const word = prWord(compactPrStatus(p).label);
        const batch = live.find(b => b.tasks.some(x => x.target === p.key));
        const who = batch ? (batch.state === "sent" ? "the agent is fixing it" : "queued, goes with your Send") : null;
        return { key: p.key, tone, text: `#${p.number} ${word}${who ? ` · ${who}` : ""}` };
      });
      body = <>
        <View style={{ flexDirection: "row", gap: 10, marginBottom: 6 }}>
          <View style={{ paddingTop: 4 }}><Icon name={waiting ? "CircleAlert" : "CircleCheck"} size={16} color={waiting ? c.statusWarning : readable(c.statusSuccess, c)} /></View>
          <Text style={[bigTitle, { flex: 1 }]}>{waiting ? `${waiting} ${waiting === 1 ? "thing needs" : "things need"} you` : "Nothing needs you right now"}</Text>
        </View>
        {!!w.goal?.trim() && <RichText plain style={[t.body, { paddingLeft: 26, color: c.foregroundMuted, marginBottom: 18 }]}>{w.goal.trim()}</RichText>}
        {(waits.length > 0 || !!main) && <><Text accessibilityRole="header" style={[t.section, { marginBottom: 6 }]}>Waiting on</Text>
          {main && <View style={{ flexDirection: "row", gap: 10, paddingVertical: 4 }}>
            <View style={{ paddingTop: 2 }}><Icon name={main.state.kind === "working" ? "LoaderCircle" : "Bot"} size={14} color={main.state.kind === "working" ? runningColor(c) : c.foregroundMuted} /></View>
            <Text style={[t.body, { flex: 1 }]}>The main agent{main.work?.text && main.work.text !== "Main agent" ? `: ${lowerLead(main.work.text)}` : ""}{main.state.text ? ` · ${lowerLead(main.state.text)}` : ""}</Text>
          </View>}
          {waits.map(x => <Pressable key={x.key} accessibilityRole="button" onPress={() => onPick({ kind: "pr", key: x.key })} style={{ flexDirection: "row", gap: 10, paddingVertical: 4 }}>
            <View style={{ paddingTop: 2 }}><Icon name="GitPullRequest" size={14} color={toneColor(c, x.tone)} /></View>
            <Text style={[t.body, { flex: 1 }]}>{x.text}</Text>
          </Pressable>)}</>}
        {main && <><Text accessibilityRole="header" style={[t.section, { marginTop: 18, marginBottom: 2 }]}>Main agent</Text>
          <View style={{ marginHorizontal: compact ? -16 : -12 }}>
            <RecentSteps agentId={main.agentId} name="the main agent" theme={theme} compact={compact} steps={4} place={place} reply={!beside} prs={w.prs} openAgent={openAgent} />
          </View></>}
      </>;
      break;
    }
  }
  return <View style={{ flex: 1, minHeight: 0 }}>
    {nav && <View style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, minHeight: 48, borderBottomWidth: 1, borderBottomColor: c.border }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to everything in this workspace" onPress={nav.back} style={{ flexDirection: "row", alignItems: "center", gap: 2, minHeight: 44, paddingHorizontal: 6 }}>
        <Icon name="ChevronLeft" size={18} color={c.foreground} /><Text style={[t.label, { fontWeight: "500" }]}>Back</Text>
      </Pressable>
      <Text numberOfLines={1} style={[t.meta, { flex: 1, textAlign: "center" }]}>{nav.where}</Text>
      <IconButton icon="ChevronUp" label="Previous" disabled={!nav.prev} onPress={() => nav.prev?.()} theme={theme} compact={compact} />
      <IconButton icon="ChevronDown" label="Next" disabled={!nav.next} onPress={() => nav.next?.()} theme={theme} compact={compact} />
    </View>}
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: pad, paddingTop: compact ? 16 : 22, paddingBottom: 32 }}>
      {/* Cards read at full width; everything else keeps a readable measure. */}
      <View style={{ width: "100%", maxWidth: open.kind === "card" ? undefined : 760 }}>{body}</View>
    </ScrollView>
  </View>;
}

const statusWord = (s: string) => s === "waiting" ? "Waiting" : s === "pending" ? "Not started" : s === "working" ? "In progress" : s === "blocked" ? "Waiting on you" : s === "done" ? "Done" : s === "waived" ? "Waived" : s;
const repairing = (p: Pr) => !!p.snapshot && p.snapshot.state === "OPEN" && (p.snapshot.failedChecks.length > 0 || !!p.snapshot.otherFailedChecks?.length || !!p.snapshot.conflict || !!p.snapshot.threads.length);
const failingPrs = (w: Workspace) => w.prs.filter(p => p.snapshot?.state === "OPEN" && (p.snapshot.failedChecks.length > 0 || !!p.snapshot.otherFailedChecks?.length || p.snapshot.conflict));

/** A subagent's line: its state in words and how long ago it last moved. */
function nodeLine(n: AgentTreeNode, now: number): string {
  const when = n.lastActivityAt ? ago(n.lastActivityAt, now) : null;
  return n.status === "running" || n.status === "initializing" ? "working" : n.status === "error" ? "stopped with an error" : n.status === "closed" ? `closed${when ? ` · ${when}` : ""}` : `idle${when ? ` · ${when}` : ""}`;
}

function cardGlyph(card: ViewCard): string {
  const kinds = new Set<string>(card.blocks.map(b => b.type));
  return kinds.has("chart") ? "ChartColumn" : kinds.has("table") ? "Table" : kinds.has("list") ? "ListChecks" : kinds.has("media") ? "Image" : kinds.has("code") ? "Code" : kinds.has("files") ? "Files" : "LayoutList";
}

/** One stack's PRs, base to top, joined by the stack line: each PR's state in words, its checks and what's queued for its agent. */
function StackLadder({ w, prs, now, theme, compact, onPick }: { w: Workspace; prs: readonly Pr[]; now: number; theme: Theme; compact: boolean; onPick: (o: Open) => void }) {
  const c = theme.colors; const t = text(c, compact);
  const live = w.batches.filter(b => b.state === "pending" || b.state === "sending" || b.state === "sent" || b.state === "uncertain");
  return <View>
    {prs.map((p, i) => {
      const tone = prTone(p); const st = compactPrStatus(p); const s = p.snapshot;
      const queued = queuedWords(live.flatMap(b => b.tasks.filter(x => x.target === p.key).map(x => ({ kind: x.kind, sent: b.state === "sent" }))));
      const checks = s?.state === "OPEN" ? checksLine(p) : null;
      return <Pressable key={p.key} accessibilityRole="button" accessibilityLabel={`#${p.number} ${s?.title ?? ""}, ${st.label}`} onPress={() => onPick({ kind: "pr", key: p.key })}
        style={state => ({ ...focusRing((state as { focused?: boolean }).focused, c, true), flexDirection: "row", gap: 12, paddingRight: 8, borderRadius: 6, backgroundColor: (state as { hovered?: boolean }).hovered ? c.surface1 : "transparent" })}>
        {/* The stack line: a dot per PR on one rule, base at the top of the list. */}
        <View style={{ width: 16, alignItems: "center" }}>
          <View style={{ width: 2, height: 12, backgroundColor: i === 0 ? "transparent" : c.border }} />
          <View style={{ width: 10, height: 10, borderRadius: 5, borderWidth: 2, borderColor: toneColor(c, tone), backgroundColor: tone === "merged" ? toneColor(c, tone) : c.surface0 }} />
          <View style={{ width: 2, flex: 1, backgroundColor: i === prs.length - 1 ? "transparent" : c.border }} />
        </View>
        <View style={{ flex: 1, minWidth: 0, paddingVertical: 6, gap: 2 }}>
          <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
            <RichText plain numberOfLines={1} style={[t.label, { flex: 1, minWidth: 0 }]}>{s?.title ?? `#${p.number}`}</RichText>
            <Text style={[t.meta, { flexShrink: 0, color: tone === "danger" || tone === "warning" ? toneColor(c, tone) : c.foregroundMuted }]}>#{p.number} · {prWord(st.label)}</Text>
          </View>
          {!!checks && <Text numberOfLines={2} style={t.small}>{checks}</Text>}
          {!!queued && <Text numberOfLines={1} style={t.small}>{queued}</Text>}
        </View>
      </Pressable>;
    })}
  </View>;
}

/** One stack in All pull requests: its name and words over its ladder; a stack that merged whole is folded to one line. */
function AllStack({ w, stack, words, now, theme, compact, onPick }: { w: Workspace; stack: string; words: string; now: number; theme: Theme; compact: boolean; onPick: (o: Open) => void }) {
  const c = theme.colors; const t = text(c, compact);
  const prs = stackOrder(w.prs.filter(p => p.stack === stack));
  const settled = prs.filter(p => p.snapshot?.state === "MERGED" || p.snapshot?.state === "CLOSED");
  const [showMerged, setShowMerged] = useState(false);
  const shown = showMerged ? prs : prs.filter(p => !settled.includes(p));
  return <View style={{ gap: 4 }}>
    <Pressable accessibilityRole="button" onPress={() => onPick({ kind: "stack", stack })} style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 }}>
      <Icon name="Layers" size={14} color={c.foreground} /><Text style={[t.label, { flex: 1 }]}>{stack}</Text><Text style={t.meta}>{words}</Text>
    </Pressable>
    <StackLadder w={w} prs={shown} now={now} theme={theme} compact={compact} onPick={onPick} />
    {settled.length > 0 && <Pressable accessibilityRole="button" accessibilityState={{ expanded: showMerged }} onPress={() => setShowMerged(v => !v)} style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: compact ? 10 : 4, paddingLeft: 28 }}>
      <Icon name={showMerged ? "ChevronDown" : "ChevronRight"} size={12} color={c.foregroundMuted} />
      <Text style={t.meta}>{showMerged ? "Hide merged" : `${settled.length} merged`}</Text>
    </Pressable>}
  </View>;
}

/** What a PR's checks are doing, in words: the failed ones by name, else running or passed. */
function checksLine(p: Pr): string | null {
  const s = p.snapshot; if (!s) return null;
  const failed = [...s.failedChecks, ...(s.otherFailedChecks ?? [])];
  if (failed.length) return `Failed: ${failed.join(", ")}`;
  const state = checksState(s);
  return state === "running" ? "Checks running" : state === "not-started" ? "Checks haven't started" : "Checks passed";
}

/** Above a card opened from a question's link: the way back to that question. */
function BackTo({ label, theme, compact, onPress }: { label: string; theme: Theme; compact: boolean; onPress: () => void }) {
  const c = theme.colors; const t = text(c, compact);
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
    style={s => ({ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 12, marginLeft: -6, paddingVertical: compact ? 10 : 4, paddingHorizontal: 6, borderRadius: 6, backgroundColor: s.pressed ? c.surface2 : (s as { hovered?: boolean }).hovered ? c.surface1 : "transparent" })}>
    <Icon name="ChevronLeft" size={14} color={c.foregroundMuted} /><Text style={[t.meta, { color: c.foreground }]}>{label}</Text>
  </Pressable>;
}

function LinkLine({ theme, compact, icon, glyph, title, url, onPress }: { theme: Theme; compact: boolean; icon?: string; glyph?: string; title: string; url: string; onPress: () => void }) {
  const c = theme.colors; const t = text(c, compact);
  return <Pressable accessibilityRole="link" accessibilityLabel={`${title}, opens ${url}`} onPress={onPress}
    style={s => ({ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: compact ? 12 : 8, paddingHorizontal: 8, marginHorizontal: -8, borderRadius: 6, backgroundColor: (s as { hovered?: boolean }).hovered ? c.surface1 : "transparent" })}>
    <RowGlyph icon={glyph ?? icon ?? "Link"} color={c.foregroundMuted} size={14} theme={theme} />
    <View style={{ flex: 1, minWidth: 0 }}><RichText plain numberOfLines={1} style={t.label}>{title}</RichText><Text numberOfLines={1} style={t.small}>{url}</Text></View>
    <Icon name="ExternalLink" size={13} color={c.foregroundMuted} />
  </Pressable>;
}

/** All pull requests' subtitle: "7 PRs in 2 stacks and 1 lone PR", each kind named only when there is one. */
function allWords(prs: number, groups: readonly { kind: "stack" | "lone" }[]): string {
  const stacks = groups.filter(g => g.kind === "stack").length; const lone = groups.length - stacks;
  const parts = [stacks ? `${stacks} ${stacks === 1 ? "stack" : "stacks"}` : null, lone ? `${lone} lone ${lone === 1 ? "PR" : "PRs"}` : null].filter(Boolean);
  return `${prs} ${prs === 1 ? "PR" : "PRs"}${parts.length ? ` in ${parts.join(" and ")}` : ""}`;
}

/** A PR's state as the index's right slot says it: the PR rows' own words, short and lower case. */
export function prWord(label: string): string {
  const words: Record<string, string> = { Conflicts: "conflict", "Checks failed": "check failed", "Optional check failed": "optional check failed", "Optional checks failed": "optional checks failed", "Changes requested": "changes requested" };
  return words[label] ?? label.toLowerCase();
}

/** The repairs queued or sent for one PR, then "N more queued" for the rest of that message (it opens the Send ask). */
function PrRepairs({ w, prKey, now, theme, compact, onPick }: { w: Workspace; prKey: string; now: number; theme: Theme; compact: boolean; onPick: (o: Open) => void }) {
  const c = theme.colors; const t = text(c, compact);
  const live = w.batches.filter(b => b.state === "pending" || b.state === "sending" || b.state === "sent" || b.state === "uncertain");
  const mine = live.flatMap(b => b.tasks.filter(x => x.target === prKey).map(x => ({ task: x, sent: b.state === "sent" })));
  const others = live.reduce((n, b) => n + b.tasks.filter(x => x.target !== prKey).length, 0);
  const send = needsYou(w, now).find(n => n.kind === "send");
  return <View style={{ marginTop: 18, paddingTop: 14, gap: 8, borderTopWidth: 1, borderTopColor: c.border }}>
    <Text accessibilityRole="header" style={t.section}>Messages to the agent</Text>
    {mine.length ? mine.map(({ task, sent }) => <View key={task.key} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Icon name={sent ? "CircleCheck" : "CircleDashed"} size={13} color={c.foregroundMuted} />
      <RichText plain style={[t.body, { flex: 1, minWidth: 0 }]}>{task.title}</RichText>
      <Text style={t.meta}>{sent ? "Sent" : "Queued"}</Text>
    </View>) : <Text style={t.meta}>Nothing for this PR is in the next message.</Text>}
    {others > 0 && <Pressable accessibilityRole="button" accessibilityLabel={`${others} more queued for other PRs${send ? ", open the Send" : ""}`} disabled={!send} onPress={() => send && onPick({ kind: "need", item: send })}
      style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: compact ? 10 : 2 }}>
      <Text style={[t.meta, send ? { color: c.foreground } : null]}>{others} more queued</Text>
      {send && <Icon name="ChevronRight" size={13} color={c.foregroundMuted} />}
    </Pressable>}
  </View>;
}

export type { Row as ViewRRow };

// ─── Prototype: three side-panel layouts (proto/view-r-panel, renders only, not for merge) ───────────────────────────
// The harness picks one with localStorage "follow-up.panel-proto" = a | b | c (a client switch, no setting, no tests).
// A. Rows, tamed: Needs you first, the goal, Spec and linked, Pull requests, Tasks; Agents last and folded; every
//    section at most 5 rows (6+: the 4 most urgent and "N more", which opens the whole list in the reader).
// B. Launcher grid: Needs you's top 3 in fixed slots, then a fixed 2-column grid of tiles (count and the most urgent
//    state in words); a tile opens its list in place of the grid, with Back; Spec opens the spec itself.
// C. Tabs: the goal and Spec on one fixed line, a fixed tab bar (Needs you | PRs | Links | Agents | Tasks), one list at
//    a time, Needs you first; the list scrolls inside, the bar never moves. Cards sit in the Agents tab, above the agents.
// D. Needs you + dock: the goal on one line, Needs you filling the panel's height (every entry that fits, "N more" past
//    it), and a fixed dock of one-line tiles at the bottom (PRs, Spec, Links, Agents, Tasks, Cards); a tile opens its
//    list in place of Needs you, with Back, and the dock stays put. On a short window Needs you shows fewer entries.
// A, C and D: a stack row opens its PRs in place under it; an agent row has its own Open chat.
export type PanelProto = "a" | "b" | "c" | "d";
export function panelProto(): PanelProto | null {
  try {
    const v = (globalThis as { localStorage?: { getItem(k: string): string | null } }).localStorage?.getItem("follow-up.panel-proto");
    return v === "a" || v === "b" || v === "c" || v === "d" ? v : null;
  } catch { return null; }
}
/** D's dock: "top" puts the tiles right under the header, above Needs you; anything else keeps it at the bottom. */
export function dockTop(): boolean {
  try { return (globalThis as { localStorage?: { getItem(k: string): string | null } }).localStorage?.getItem("follow-up.panel-dock") === "top"; } catch { return false; }
}
const CAP = 5;

/** A section's whole list, for a pane (B, C) and the reader's "N more" (A). */
function protoRows(index: Index, w: Workspace, theme: Theme, s: IndexSection): Row[] {
  const c = theme.colors;
  const rows = index.rows.filter(r => r.section === s && r.open.kind !== "overview");
  if (s === "links") return [
    ...(w.spec?.url ? rows.filter(r => r.key === "spec") : []),
    ...index.linked.map((i): Row => ({ key: `link:${i.key}`, section: "links", icon: `kind:${i.kind}`, color: c.foregroundMuted, title: i.title ?? i.key, open: { kind: "link", key: i.key } })),
  ];
  if (s === "tasks") return [...rows.filter(r => r.icon === "CircleAlert"), ...rows.filter(r => r.icon !== "CircleAlert" && r.key !== "tasks-done"), ...rows.filter(r => r.key === "tasks-done")];
  return rows;
}
/** At most CAP rows: past it, the CAP-1 most urgent and "N more". */
function capped(rows: Row[], s: IndexSection, theme: Theme, open: Open): Row[] {
  if (rows.length <= CAP) return rows;
  const shown = rows.slice(0, CAP - 1);
  return [...shown, { key: `more:${s}`, section: s, icon: "Ellipsis", color: theme.colors.foregroundMuted, title: `${rows.length - shown.length} more`, open, a11y: `${rows.length - shown.length} more ${SECTION_LABEL[s] || ""}, the whole list in the reader` }];
}

type ProtoProps = {
  proto: PanelProto; index: Index; w: Workspace; theme: Theme; compact: boolean; wide: boolean; selected: string | null;
  pane: string | null; setPane: (p: string | null) => void; onPick: (r: Row) => void; openOpen: (o: Open) => void; editLinks: () => void;
  openAgent?: (id: string) => void;
  /** Stacks opened in place (A, C, D). */ stacks?: readonly string[]; toggleStack?: (stack: string) => void;
};
function ProtoBody(p: ProtoProps) {
  const [stacks, setStacks] = useState<readonly string[]>([]);
  const q = { ...p, stacks, toggleStack: (st: string) => setStacks(prev => prev.includes(st) ? prev.filter(x => x !== st) : [...prev, st]) };
  return p.proto === "a" ? <ProtoRowsView {...q} /> : p.proto === "b" ? <ProtoGrid {...p} /> : p.proto === "c" ? <ProtoTabs {...q} /> : <ProtoDock {...q} />;
}

/** A stack row's PRs in place under it, base to top (A, C, D), each opening in the reader. */
function expandRows(rows: Row[], w: Workspace, theme: Theme, open: readonly string[] | undefined): Row[] {
  if (!open) return rows;
  const c = theme.colors;
  return rows.flatMap(r => {
    if (r.open.kind !== "stack") return [r];
    const st = r.open.stack; const on = open.includes(st);
    const head: Row = { ...r, expanded: on, a11y: `${r.a11y ?? r.title}, ${on ? "open" : "opens its PRs here"}` };
    if (!on) return [head];
    return [head, ...stackOrder(w.prs.filter(p => p.stack === st)).map((p): Row => {
      const tone = prTone(p); const word = prWord(compactPrStatus(p).label);
      return { key: `pr:${p.key}`, section: "prs", icon: tone === "merged" ? "GitMerge" : tone === "draft" ? "GitPullRequestDraft" : "GitPullRequest", color: toneColor(c, tone), depth: 1,
        title: p.snapshot?.title ?? `#${p.number}`, meta: `#${p.number} · ${word}`, metaColor: tone === "danger" || tone === "warning" || tone === "approved" ? toneColor(c, tone) : undefined,
        a11y: `#${p.number} ${p.snapshot?.title ?? ""}, ${word}`, open: { kind: "pr", key: p.key } };
    })];
  });
}

/** One row of a prototype list: a stack row opens its PRs in place; an agent row carries its own Open chat. */
function ProtoRow({ row: r, p, lines = 1 }: { row: Row; p: ProtoProps; lines?: number }) {
  const { theme, compact, selected, onPick, openAgent, toggleStack } = p;
  const press = () => r.open.kind === "stack" && toggleStack ? toggleStack(r.open.stack) : onPick(r);
  const row = <IndexRow row={r} selected={selected === r.key} theme={theme} compact={compact} lines={lines} onPress={press} />;
  if (r.open.kind !== "agent" || !openAgent) return row;
  const id = r.open.id;
  return <View style={{ flexDirection: "row", alignItems: "center" }}>
    <View style={{ flex: 1, minWidth: 0 }}>{row}</View>
    <View style={{ marginRight: compact ? 4 : 2 }}><IconButton icon="MessageSquare" label={`Open chat: ${r.title}`} tooltip onPress={() => openAgent(id)} theme={theme} compact={compact} /></View>
  </View>;
}

function toneInk(c: Theme["colors"], tone: "danger" | "warning" | "plain") {
  return tone === "danger" ? c.statusDanger : tone === "warning" ? readable(c.statusWarning, c) : c.foregroundMuted;
}

function ProtoHead({ label, count, state, tone, theme, compact, fold, right, words }: { label: string; count?: number; state?: string | null; tone?: "danger" | "warning" | "plain"; theme: Theme; compact: boolean; fold?: { open: boolean; toggle: () => void }; right?: ReactNode; words?: boolean }) {
  const c = theme.colors; const t = text(c, compact);
  const inner = <>
    {fold && <Icon name={fold.open ? "ChevronDown" : "ChevronRight"} size={12} color={c.foregroundMuted} />}
    <Text accessibilityRole="header" style={t.section}>{label}</Text>
    {!!count && <Text style={[t.section, { color: label === "Needs you" ? readable(c.statusWarning, c) : c.foregroundMuted, fontVariant: ["tabular-nums"] }]}>{count}</Text>}
    {(words || !fold || !fold.open) && !!state && <Text numberOfLines={1} style={[t.small, { flexShrink: 1, color: toneInk(c, tone ?? "plain") }]}>{state}</Text>}
  </>;
  const style = { flex: 1, minWidth: 0, flexDirection: "row" as const, alignItems: "center" as const, gap: 6, paddingLeft: compact ? 16 : 14, paddingRight: 8, minHeight: compact ? 40 : 26, borderRadius: 6 };
  return <View style={{ flexDirection: "row", alignItems: "center" }}>
    {fold ? <Pressable accessibilityRole="button" accessibilityState={{ expanded: fold.open }} aria-expanded={fold.open} accessibilityLabel={`${label}${count ? `, ${count}` : ""}${state ? `, ${state}` : ""}`} onPress={fold.toggle}
      style={s => ({ ...focusRing((s as { focused?: boolean }).focused, c, true), ...style, backgroundColor: (s as { hovered?: boolean }).hovered ? c.surface1 : "transparent" })}>{inner}</Pressable>
      : <View style={style}>{inner}</View>}
    {right}
  </View>;
}

function HeadLink({ label, a11y, onPress, theme, compact }: { label: string; a11y: string; onPress: () => void; theme: Theme; compact: boolean }) {
  const c = theme.colors; const t = text(c, compact);
  return <Pressable accessibilityRole="button" accessibilityLabel={a11y} onPress={onPress}
    style={s => ({ ...focusRing((s as { focused?: boolean }).focused, c, true), paddingHorizontal: 8, minHeight: compact ? 40 : 26, justifyContent: "center", borderRadius: 6, marginRight: compact ? 8 : 6, backgroundColor: (s as { hovered?: boolean }).hovered ? c.surface1 : "transparent" })}>
    <Text style={[t.small, { color: c.foreground }]}>{label}</Text>
  </Pressable>;
}

/** A. Rows, tamed. */
function ProtoRowsView(p: ProtoProps) {
  const order: IndexSection[] = ["needs", "goal", "links", "prs", "tasks", "cards", "agents"];
  return <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 12, paddingTop: p.wide ? 4 : 0 }}>
    {order.map(s => <ProtoRowsSection key={s} s={s} p={p} />)}
  </ScrollView>;
}
function ProtoRowsSection({ s, p }: { s: IndexSection; p: ProtoProps }) {
  const { index, w, theme, compact, wide, selected, onPick, openOpen } = p;
  const c = theme.colors; const t = text(c, compact);
  const fold = useFold(`view-r-a.${s}`, s !== "agents");
  if (s === "goal") {
    const goal = index.rows.find(r => r.section === "goal");
    return goal ? <View style={{ marginTop: compact ? 8 : 6 }}><IndexRow row={goal} selected={selected === goal.key} theme={theme} compact={compact} lines={wide ? 2 : 1} onPress={() => onPick(goal)} /></View> : null;
  }
  // Spec and linked keeps its own three-and-more (the spec, three linked, "N more"): five rows at most already.
  const all = s === "links" ? index.rows.filter(r => r.section === "links") : protoRows(index, w, theme, s);
  if (!all.length && s !== "needs") return null;
  const rows = expandRows(s === "links" ? all : capped(all, s, theme, s === "prs" ? { kind: "prs-all" } : { kind: "list", section: s }), w, theme, p.stacks);
  const sum = index.summary(s);
  return <View style={{ marginTop: compact ? 12 : 8 }}>
    {/* The section's most urgent state in words beside its count, open or folded ("20 · 1 to fix"). */}
    <ProtoHead label={SECTION_LABEL[s]} count={sum.count} state={s === "needs" ? null : sum.state} words tone={sum.tone} theme={theme} compact={compact} fold={fold}
      right={s === "prs" && fold.open ? <HeadLink label="All" a11y="All pull requests, in the reader" onPress={() => openOpen({ kind: "prs-all" })} theme={theme} compact={compact} /> : null} />
    {fold.open && !rows.length && <Text style={[t.meta, { paddingHorizontal: compact ? 16 : 14, paddingVertical: 6 }]}>Nothing needs you right now</Text>}
    {fold.open && rows.map(r => <ProtoRow key={r.key} row={r} p={p} lines={s === "needs" && !r.key.startsWith("more:") ? 2 : 1} />)}
  </View>;
}

/** Needs you's top N in fixed slots (B): the block is as tall at 0, 2 or 20 entries, so nothing under it moves. */
function NeedsSlots({ index, w, theme, compact, selected, onPick, slots }: { index: Index; w: Workspace; theme: Theme; compact: boolean; selected: string | null; onPick: (r: Row) => void; slots: number }) {
  const c = theme.colors; const t = text(c, compact);
  const all = protoRows(index, w, theme, "needs");
  const sum = index.summary("needs");
  const rowH = compact ? 64 : 50;
  const moreH = compact ? 40 : 28;
  return <View style={{ marginTop: compact ? 8 : 6 }}>
    <ProtoHead label="Needs you" count={sum.count} theme={theme} compact={compact} />
    <View style={{ height: slots * rowH + moreH }}>
      {!all.length && <Text style={[t.meta, { paddingHorizontal: compact ? 16 : 14, paddingVertical: 8 }]}>Nothing needs you right now</Text>}
      {all.slice(0, slots).map(r => <View key={r.key} style={{ height: rowH, overflow: "hidden" }}>
        <IndexRow row={r} selected={selected === r.key} theme={theme} compact={compact} lines={2} onPress={() => onPick(r)} />
      </View>)}
      {all.length > slots && <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: moreH, justifyContent: "center" }}>
        <IndexRow row={{ key: "more:needs", section: "needs", icon: "Ellipsis", color: c.foregroundMuted, title: `${all.length - slots} more`, open: { kind: "list", section: "needs" }, a11y: `${all.length - slots} more that need you, the whole list in the reader` }}
          selected={selected === "more:needs"} theme={theme} compact={compact} lines={1} onPress={() => onPick({ key: "more:needs", section: "needs", icon: "Ellipsis", color: c.foregroundMuted, title: "", open: { kind: "list", section: "needs" } })} />
      </View>}
    </View>
  </View>;
}

type TileDef = { key: string; label: string; icon: string; count: number | null; words: string | null; tone: "danger" | "warning" | "plain" };
function tiles(index: Index, w: Workspace): TileDef[] {
  const prs = index.summary("prs"); const agents = index.summary("agents"); const tasks = index.summary("tasks");
  const linkedN = index.linked.length;
  const done = followUpObligations(w).filter(o => o.status === "done" || o.status === "waived").length;
  const kinds = [...new Set(index.linked.map(i => i.kind === "linear" ? "issues" : i.kind === "artifact" ? "artifacts" : i.kind === "doc" ? "docs" : "links"))];
  return [
    { key: "prs", label: "Pull requests", icon: "GitPullRequest", count: prs.count, words: prs.state, tone: prs.tone },
    { key: "spec", label: "Spec", icon: "FileText", count: null, words: w.spec?.url ? w.spec.title || "Opens the spec" : "No spec yet", tone: "plain" },
    { key: "links", label: "Links", icon: "Link", count: linkedN, words: linkedN ? kinds.slice(0, 3).join(", ") : "Nothing linked", tone: "plain" },
    { key: "agents", label: "Agents", icon: "Bot", count: agents.count, words: agents.state, tone: "plain" },
    { key: "tasks", label: "Tasks", icon: "ListChecks", count: tasks.count, words: [tasks.state ?? (tasks.count ? "open" : "none open"), done ? `${done} done` : null].filter(Boolean).join(" · "), tone: tasks.tone },
    { key: "overview", label: "Overview", icon: "Target", count: null, words: w.goal?.trim() || "The goal and what it waits on", tone: "plain" },
  ];
}

/** B. Launcher grid. */
function ProtoGrid(p: ProtoProps) {
  const { index, w, theme, compact, selected, onPick, openOpen, pane, setPane } = p;
  const c = theme.colors; const t = text(c, compact);
  if (pane) return <PaneList {...p} section={pane as IndexSection} back={() => setPane(null)} />;
  const press = (k: string) => {
    if (k === "spec") { if (w.spec?.url) openLinkQuietly(w.spec.url, { workspaceId: w.id }); else openOpen({ kind: "spec" }); return; }
    if (k === "overview") { openOpen({ kind: "overview" }); return; }
    setPane(k);
  };
  return <View style={{ flex: 1, minHeight: 0 }}>
    <NeedsSlots index={index} w={w} theme={theme} compact={compact} selected={selected} onPick={onPick} slots={3} />
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: compact ? 12 : 10, paddingTop: compact ? 12 : 10 }}>
      {tiles(index, w).map(d => <Pressable key={d.key} accessibilityRole="button" accessibilityLabel={`${d.label}${d.count != null ? `, ${d.count}` : ""}${d.words ? `, ${d.words}` : ""}`} onPress={() => press(d.key)}
        style={s => ({ ...focusRing((s as { focused?: boolean }).focused, c, true), flexBasis: "47%", flexGrow: 1, height: compact ? 84 : 72, padding: compact ? 12 : 10, gap: 4, borderRadius: 8, borderWidth: 1, borderColor: c.border,
          backgroundColor: (s as { pressed?: boolean }).pressed ? c.surface2 : (s as { hovered?: boolean }).hovered ? c.surface2 : c.surface1 })}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
          <Icon name={d.icon} size={14} color={d.tone === "plain" ? c.foregroundMuted : toneInk(c, d.tone)} />
          <Text numberOfLines={1} style={[t.label, { flex: 1, fontWeight: "600" }]}>{d.label}</Text>
          {d.key === "spec" && !!w.spec?.url && <Icon name="ArrowUpRight" size={13} color={c.foregroundMuted} />}
        </View>
        {/* "20 · 1 to fix": the count in place, then the most urgent state in words. */}
        <Text numberOfLines={2} style={[t.small, { color: c.foregroundMuted }]}>
          {d.count != null && <Text style={{ color: c.foreground, fontWeight: "600", fontVariant: ["tabular-nums"] }}>{d.count}</Text>}
          {d.count != null && !!d.words && " · "}
          {!!d.words && <Text style={{ color: toneInk(c, d.tone) }}>{d.words}</Text>}
        </Text>
      </Pressable>)}
    </View>
  </View>;
}

/** A section's whole list in the panel (B's tile, C's tab body), each row opening its item in the reader. */
function PaneList(p: ProtoProps & { section: IndexSection; back?: () => void; cardsIn?: boolean }) {
  const { index, w, theme, compact, selected, onPick, openOpen, section, back, cardsIn } = p;
  const c = theme.colors; const t = text(c, compact);
  const rows = expandRows(protoRows(index, w, theme, section), w, theme, p.stacks);
  // C: the agents' cards above the agents in the Agents tab.
  const cardRows = cardsIn && section === "agents" ? protoRows(index, w, theme, "cards") : [];
  const sub = (label: string, n: number) => <Text accessibilityRole="header" style={[t.section, { paddingHorizontal: compact ? 16 : 14, paddingTop: 8, paddingBottom: 2 }]}>{label} <Text style={{ color: c.foregroundMuted }}>{n}</Text></Text>;
  const sum = index.summary(section);
  const label = section === "links" ? "Spec and linked" : SECTION_LABEL[section];
  void selected; void onPick;
  return <View style={{ flex: 1, minHeight: 0 }}>
    {back && <View style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 6, minHeight: compact ? 48 : 36, borderBottomWidth: 1, borderBottomColor: c.border }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to everything in this workspace" onPress={back}
        style={s => ({ ...focusRing((s as { focused?: boolean }).focused, c, true), flexDirection: "row", alignItems: "center", gap: 2, minHeight: compact ? 44 : 28, paddingHorizontal: 6, borderRadius: 6, backgroundColor: (s as { hovered?: boolean }).hovered ? c.surface1 : "transparent" })}>
        <Icon name="ChevronLeft" size={16} color={c.foreground} /><Text style={[t.label, { fontWeight: "500" }]}>Back</Text>
      </Pressable>
      <Text numberOfLines={1} style={[t.label, { flex: 1, fontWeight: "600" }]}>{label} <Text style={{ color: c.foregroundMuted, fontWeight: "400" }}>{sum.count || rows.length}</Text></Text>
      {!!sum.state && <Text numberOfLines={1} style={[t.small, { color: toneInk(c, sum.tone), marginRight: 6, flexShrink: 1 }]}>{sum.state}</Text>}
    </View>}
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingTop: 6, paddingBottom: 16 }}>
      {!rows.length && <Text style={[t.meta, { paddingHorizontal: compact ? 16 : 14, paddingVertical: 8 }]}>{section === "needs" ? "Nothing needs you right now" : "Nothing here yet"}</Text>}
      {cardRows.length > 0 && <>{sub("Cards", cardRows.length)}{cardRows.map(r => <ProtoRow key={r.key} row={r} p={p} />)}{sub("Agents", index.summary("agents").count)}</>}
      {rows.map(r => <ProtoRow key={r.key} row={r} p={p} lines={section === "needs" ? 2 : 1} />)}
      {section === "prs" && rows.length > 0 && <View style={{ flexDirection: "row", paddingHorizontal: compact ? 8 : 6, paddingTop: 6 }}><HeadLink label="All pull requests, base to top" a11y="All pull requests, in the reader" onPress={() => openOpen({ kind: "prs-all" })} theme={theme} compact={compact} /></View>}
      {section === "links" && <View style={{ flexDirection: "row", paddingHorizontal: compact ? 8 : 6, paddingTop: 6 }}><HeadLink label="Edit spec and linked" a11y="Edit spec and linked" onPress={() => openOpen({ kind: "links-all" })} theme={theme} compact={compact} /></View>}
    </ScrollView>
  </View>;
}

/** C. Tabs. */
function ProtoTabs(p: ProtoProps) {
  const { index, w, theme, compact, selected, onPick, openOpen, pane, setPane } = p;
  const c = theme.colors; const t = text(c, compact);
  const tab = (pane ?? "needs") as IndexSection;
  const goal = index.rows.find(r => r.section === "goal");
  const tabsDef: { s: IndexSection; label: string }[] = [{ s: "needs", label: "Needs you" }, { s: "prs", label: "PRs" }, { s: "links", label: "Links" }, { s: "agents", label: "Agents" }, { s: "tasks", label: "Tasks" }];
  const countOf = (s: IndexSection) => s === "links" ? index.linked.length : index.summary(s).count;
  return <View style={{ flex: 1, minHeight: 0 }}>
    {/* The goal (opens the overview) and the spec, one fixed line above the bar. */}
    <View style={{ flexDirection: "row", alignItems: "center", paddingTop: compact ? 4 : 4, paddingRight: compact ? 8 : 6 }}>
      <View style={{ flex: 1, minWidth: 0 }}>{goal && <IndexRow row={goal} selected={selected === goal.key} theme={theme} compact={compact} lines={1} onPress={() => onPick(goal)} />}</View>
      {!!w.spec?.url && <Pressable accessibilityRole="button" accessibilityLabel={`Open the spec: ${w.spec.title || "Spec"}`} onPress={() => w.spec?.url && openLinkQuietly(w.spec.url, { workspaceId: w.id })}
        style={s => ({ ...focusRing((s as { focused?: boolean }).focused, c, true), flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 9, minHeight: compact ? 40 : 28, borderRadius: 6, borderWidth: 1, borderColor: c.border, backgroundColor: (s as { hovered?: boolean }).hovered ? c.surface2 : c.surface1 })}>
        <Icon name="FileText" size={13} color={c.foreground} /><Text style={[t.small, { color: c.foreground }]}>Spec</Text>
      </Pressable>}
    </View>
    <View accessibilityRole="tablist" style={{ flexDirection: "row", marginTop: 4, paddingHorizontal: compact ? 4 : 4, borderBottomWidth: 1, borderBottomColor: c.border }}>
      {tabsDef.map(d => {
        const on = d.s === tab; const n = countOf(d.s); const sum = index.summary(d.s);
        const ink = d.s === "needs" && n ? readable(c.statusWarning, c) : sum.tone === "danger" ? c.statusDanger : c.foregroundMuted;
        return <Pressable key={d.s} accessibilityRole="tab" accessibilityState={{ selected: on }} aria-selected={on} accessibilityLabel={`${d.label}, ${n}${sum.state ? `, ${sum.state}` : ""}`} onPress={() => setPane(d.s)}
          style={s => ({ ...focusRing((s as { focused?: boolean }).focused, c, true), flex: d.s === "needs" ? 1.35 : 1, minWidth: 0, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 4, minHeight: compact ? 44 : 34,
            borderBottomWidth: 2, borderBottomColor: on ? c.foreground : "transparent", backgroundColor: (s as { hovered?: boolean }).hovered && !on ? c.surface1 : "transparent" })}>
          <Text numberOfLines={1} style={[t.small, { color: on ? c.foreground : c.foregroundMuted, fontWeight: on ? "600" : "500" }]}>{d.label}</Text>
          <Text style={[t.small, { color: ink, fontWeight: "600", fontVariant: ["tabular-nums"] }]}>{n}</Text>
        </Pressable>;
      })}
    </View>
    <PaneList {...p} section={tab} cardsIn />
  </View>;
}

/**
 * D's Needs you: every entry that fits the height it is given, "N more" past it. Each row is measured; rows that don't
 * fit stay laid out (so their heights are known), clipped and hidden, and "N more" sits right under the last whole one.
 */
function NeedsFill(p: ProtoProps) {
  const { index, w, theme, compact } = p;
  const c = theme.colors; const t = text(c, compact);
  const all = protoRows(index, w, theme, "needs");
  const sum = index.summary("needs");
  const [box, setBox] = useState(0);
  const [hs, setHs] = useState<Record<string, number>>({});
  const moreH = compact ? 44 : 30;
  let fit = all.length; let y = 0;
  if (box && all.every(r => hs[r.key])) {
    const total = all.reduce((n, r) => n + hs[r.key]!, 0);
    if (total > box) {
      fit = 0; y = 0;
      for (const r of all) { if (y + hs[r.key]! + moreH > box) break; y += hs[r.key]!; fit++; }
    }
  }
  const more = all.length - fit;
  const moreRow: Row = { key: "more:needs", section: "needs", icon: "Ellipsis", color: c.foregroundMuted, title: `${more} more`, open: { kind: "list", section: "needs" }, a11y: `${more} more that need you, the whole list in the reader` };
  return <View style={{ flex: 1, minHeight: 0 }}>
    {/* Nothing waiting: the "Nothing needs you" line stands in for the head. */}
    {all.length > 0 && <ProtoHead label="Needs you" count={sum.count} theme={theme} compact={compact} />}
    <View testID="follow-up-needs-fill" onLayout={e => setBox(Math.floor(e.nativeEvent.layout.height))} style={{ flex: 1, minHeight: 0, overflow: "hidden" }}>
      {!all.length && <NothingNeedsYou {...p} />}
      {all.map((r, i) => <View key={r.key} onLayout={e => { const h = Math.ceil(e.nativeEvent.layout.height); setHs(prev => prev[r.key] === h ? prev : { ...prev, [r.key]: h }); }}
        aria-hidden={i >= fit} pointerEvents={i >= fit ? "none" : "auto"} style={{ opacity: i >= fit ? 0 : 1 }}>
        <ProtoRow row={r} p={p} lines={2} />
      </View>)}
      {more > 0 && <View style={{ position: "absolute", left: 0, right: 0, top: y, height: moreH, justifyContent: "center", backgroundColor: c.surface0 }}>
        <ProtoRow row={moreRow} p={p} />
      </View>}
    </View>
  </View>;
}

/**
 * D with nothing waiting: never a blank box. "Nothing needs you", then what is moving now, in the Agents and Pull
 * requests lists' own rows (running agents with their status line, then PRs waiting on checks or review), at most 5;
 * with nothing moving either, only the line and the last activity's age.
 */
const MOVING_CAP = 5;
function NothingNeedsYou(p: ProtoProps) {
  const { index, w, theme, compact } = p;
  const c = theme.colors; const t = text(c, compact);
  const agents = index.rows.filter(r => r.section === "agents" && r.open.kind === "agent" && r.icon === "LoaderCircle");
  const prs = w.prs.filter(x => prTone(x) === "pending").map((x): Row => {
    const word = prWord(compactPrStatus(x).label);
    return { key: `pr:${x.key}`, section: "prs", icon: "GitPullRequest", color: toneColor(c, "pending"), title: x.snapshot?.title ?? `#${x.number}`, meta: word, a11y: `#${x.number} ${x.snapshot?.title ?? ""}, ${word}`, open: { kind: "pr", key: x.key } };
  });
  const moving = [...agents, ...prs].slice(0, MOVING_CAP);
  // One unit ("2h ago", not "1h 29m ago"), so the line fits a panel.
  const last = index.lastAt ? ago(index.lastAt, index.now).replace(/^(\S+) \S+ ago$/, "$1 ago") : null;
  const line = moving.length || !last ? "Nothing needs you" : `Nothing needs you · last activity ${last}`;
  return <View testID="follow-up-nothing-needs-you">
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: compact ? 16 : 14, paddingTop: 6, paddingBottom: moving.length ? 6 : 8 }}>
      <Icon name="Check" size={14} color={c.foregroundMuted} />
      <Text numberOfLines={1} style={[t.label, { flexShrink: 1, color: c.foregroundMuted }]}>{line}</Text>
    </View>
    {moving.map(r => <ProtoRow key={r.key} row={r} p={p} />)}
  </View>;
}

type DockTile = { key: string; label: string; icon: string; count: number | null; words: string | null; tone: "danger" | "warning" | "plain"; grow: number };
/** D's dock: one-line tiles in two fixed rows, the same at any count; a tile opens its list in place of Needs you. */
function Dock(p: ProtoProps) {
  const { index, w, theme, compact, pane, setPane, openOpen } = p;
  const c = theme.colors;
  const prs = index.summary("prs"); const agents = index.summary("agents"); const tasks = index.summary("tasks"); const cards = index.summary("cards");
  const tilesDef: DockTile[][] = [
    [{ key: "prs", label: "PRs", icon: "GitPullRequest", count: prs.count, words: prs.tone === "plain" ? null : prs.state, tone: prs.tone, grow: 1.7 },
      { key: "spec", label: "Spec", icon: "FileText", count: null, words: null, tone: "plain", grow: 1 },
      { key: "links", label: "Links", icon: "Link", count: index.linked.length, words: null, tone: "plain", grow: 1 }],
    [{ key: "agents", label: "Agents", icon: "Bot", count: agents.count, words: null, tone: "plain", grow: 1 },
      { key: "tasks", label: "Tasks", icon: "ListChecks", count: tasks.count, words: tasks.tone === "plain" ? null : tasks.state, tone: tasks.tone, grow: 1 },
      { key: "cards", label: "Cards", icon: "LayoutList", count: cards.count, words: null, tone: "plain", grow: 1 }],
  ];
  const press = (k: string) => {
    if (k === "spec") { if (w.spec?.url) openLinkQuietly(w.spec.url, { workspaceId: w.id }); else openOpen({ kind: "spec" }); return; }
    setPane(pane === k ? null : k);
  };
  const fs = compact ? 13 : 12;
  const top = dockTop();
  return <View testID="follow-up-dock" style={{ flexShrink: 0, gap: 6, paddingHorizontal: compact ? 10 : 8, paddingTop: 8, paddingBottom: compact ? 10 : 8, ...(top ? { borderBottomWidth: 1, borderBottomColor: c.border } : { borderTopWidth: 1, borderTopColor: c.border }), backgroundColor: c.surface0 }}>
    {tilesDef.map((line, i) => <View key={i} style={{ flexDirection: "row", gap: 6 }}>
      {line.map(d => {
        const on = pane === d.key;
        const label = [d.label, d.count != null ? String(d.count) : null, d.words].filter(Boolean).join(" · ");
        return <Pressable key={d.key} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={d.key === "spec" ? `Spec: ${w.spec?.title || "no spec yet"}, opens the doc` : `${label}, the list here`} onPress={() => press(d.key)}
          style={s => ({ ...focusRing((s as { focused?: boolean }).focused, c, true), flex: d.grow, minWidth: 0, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, height: compact ? 44 : 32, paddingHorizontal: 8, borderRadius: 7, borderWidth: 1,
            borderColor: on ? c.foregroundMuted : c.border, backgroundColor: on ? c.surface2 : (s as { hovered?: boolean }).hovered ? c.surface2 : c.surface1 })}>
          <Icon name={d.icon} size={13} color={d.tone === "plain" ? c.foregroundMuted : toneInk(c, d.tone)} />
          <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: fs, lineHeight: 16, color: c.foreground, fontWeight: on ? "600" : "500" }}>
            {d.label}{d.count != null && <Text style={{ color: c.foregroundMuted, fontVariant: ["tabular-nums"] }}>{` ${d.count}`}</Text>}
            {!!d.words && <Text style={{ color: toneInk(c, d.tone), fontWeight: "500" }}>{` · ${d.words}`}</Text>}
          </Text>
          {d.key === "spec" && <Icon name="ArrowUpRight" size={12} color={c.foregroundMuted} />}
        </Pressable>;
      })}
    </View>)}
  </View>;
}

/** D. Needs you + dock. */
function ProtoDock(p: ProtoProps) {
  const { index, theme, compact, selected, pane, setPane } = p;
  const goal = index.rows.find(r => r.section === "goal");
  const top = dockTop();
  // Top: the tiles right under the header, then the goal and Needs you (or the open list) below them.
  return <View style={{ flex: 1, minHeight: 0 }}>
    {top && <Dock {...p} />}
    {goal && <View style={{ paddingTop: 4 }}><IndexRow row={goal} selected={selected === goal.key} theme={theme} compact={compact} lines={1} onPress={() => p.onPick(goal)} /></View>}
    {pane ? <PaneList {...p} section={pane as IndexSection} back={() => setPane(null)} /> : <NeedsFill {...p} />}
    {!top && <Dock {...p} />}
  </View>;
}
