/**
 * Group by stack on the Pull requests page (docs/prs.md#group-by-stack, shared/pr-stacks.ts): the header's toggle, a
 * stack card (its header with the stack bar, what holds it, Merge and Copy stack; its rows head first on one rail, its
 * merged PRs folded, its trunk), and the rail and place a stacked row draws when the page isn't grouped.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Platform, View } from "react-native";
import { Icon, copyText } from "@getpaseo/plugin/client/ui";
import { Pressable, Text } from "./text";
import { useText } from "./i18n";
import { focusRing, type Theme } from "./kit";
import { isLight, segmentPaint, toneColor, withAlpha } from "./theme";
import type { PrTone } from "../shared/pr-tone";
import { SmallButton, MONO, toneInk } from "./pr-detail";
import { IconButton } from "./kit";
import { runAction } from "./toast-store";
import { barMarks } from "../shared/attention";
import { refOf } from "../shared/forge";
import { age, prKey, type InboxPr, type Row, type Section } from "../shared/pr-inbox";
import { stackLines } from "../shared/pr-menu";
import { cardLines, stackCounts, stackMergeLabel, stackProgress, stackSegments, stackTip, type CardLine, type StackCard } from "../shared/pr-stacks";

const hovered = (s: unknown) => !!(s as { hovered?: boolean }).hovered;
const focused = (s: unknown) => (s as { focused?: boolean }).focused;

/** The hover title on a View (React Native Web drops `title`; it goes on the DOM node, as GlyphIcon does). */
function useTitle(tip: string) {
  const node = useRef<View>(null);
  useEffect(() => { if (Platform.OS === "web" && tip) (node.current as unknown as { setAttribute?: (k: string, v: string) => void } | null)?.setAttribute?.("title", tip); }, [tip]);
  return node;
}

/** The rail's x inside a row's left padding (px): clear of the keyboard's cursor bar at 0–3. */
const RAIL_X = 6;
const NODE = 8;

/**
 * A stacked row's place on its stack's rail: a line up to the row above and down to the row below when they are of the
 * same stack, and a node at the row's middle. Drawn in the row's left padding, so nothing in the row moves.
 */
export function RailMark({ theme, up, down, merged = false }: { theme: Theme; up: boolean; down: boolean; merged?: boolean }) {
  const c = theme.colors;
  const line = withAlpha(c.foregroundMuted, isLight(c) ? 0.42 : 0.5);
  return <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: "absolute", left: RAIL_X - NODE / 2 + 1, top: 0, bottom: 0, width: NODE, alignItems: "center" }}>
    <View style={{ width: 2, flex: 1, backgroundColor: up ? line : "transparent" }} />
    <View style={{ width: NODE, height: NODE, borderRadius: NODE / 2, borderWidth: 2, borderColor: merged ? toneInk(c, "merged") : withAlpha(c.foregroundMuted, 0.9), backgroundColor: merged ? toneInk(c, "merged") : c.surface0 }} />
    <View style={{ width: 2, flex: 1, backgroundColor: down ? line : "transparent" }} />
  </View>;
}

/** A stacked row's place ("2/3") on its meta line; its hover says which stack and where (`stackTip`). */
export function StackPlace({ theme, row, stack, size = 12, fontSize = 12, lineHeight = 16 }: { theme: Theme; row: Row; stack: readonly InboxPr[] | undefined; size?: number; fontSize?: number; lineHeight?: number }) {
  const c = theme.colors; const tr = useText();
  const tip = row.stack && stack ? stackTip(row, stack, tr) : "";
  const node = useTitle(tip);
  if (!row.stack) return null;
  return <View ref={node} accessible accessibilityLabel={tip} style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
    <Icon name="Layers" size={size} color={c.foregroundMuted} />
    <Text style={{ color: c.foregroundMuted, fontSize, lineHeight, fontVariant: ["tabular-nums"] }}>{`${row.stack.at}/${row.stack.of}`}</Text>
  </View>;
}

/** The header's Group by stack switch: kept per developer (`prs_group`); on a phone an icon of the same size as its neighbours. */
export function GroupToggle({ theme, compact, on, onChange }: { theme: Theme; compact: boolean; on: boolean; onChange: (on: boolean) => void }) {
  const c = theme.colors; const tr = useText();
  const label = tr("prs.stack.group");
  // Hover says what it is on every width (the phone's word is short); the switch's name is the whole label.
  const node = useTitle(label);
  const ink = on ? c.accent : c.foregroundMuted;
  return <View ref={node} collapsable={false}>
    <Pressable accessibilityRole="switch" accessibilityState={{ checked: on }} aria-checked={on} accessibilityLabel={label} onPress={() => onChange(!on)}
      style={state => ({ ...focusRing(focused(state), c), flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minHeight: compact ? 44 : 28, minWidth: compact ? 44 : undefined, paddingHorizontal: compact ? 10 : 10, borderRadius: 6, borderWidth: 1,
        borderColor: on ? withAlpha(c.accent, 0.45) : c.border, backgroundColor: on ? withAlpha(c.accent, isLight(c) ? 0.08 : 0.16) : hovered(state) ? c.surface1 : "transparent" })}>
      <Icon name="Layers" size={compact ? 16 : 13} color={ink} />
      <Text numberOfLines={1} style={{ color: on ? c.accent : c.foreground, fontSize: compact ? 13 : 12, lineHeight: 16, fontWeight: on ? "600" : "500" }}>{compact ? tr("prs.stack.groupShort") : label}</Text>
    </Pressable>
  </View>;
}

/** A stack bar segment's fill: its state is the colour of the whole slot (merged, approved, failing, threads), a draft hollow. */
function stackFill(c: Theme["colors"], tone: PrTone): { backgroundColor: string; borderColor: string } {
  const quiet = withAlpha(c.foregroundMuted, isLight(c) ? 0.22 : 0.3);
  switch (tone) {
    case "merged": case "closed": return { backgroundColor: segmentPaint(c, tone).fill, borderColor: "transparent" };
    case "approved": case "danger": case "warning": return { backgroundColor: toneColor(c, tone), borderColor: "transparent" };
    case "draft": return { backgroundColor: "transparent", borderColor: withAlpha(c.foregroundMuted, 0.7) };
    default: return { backgroundColor: quiet, borderColor: "transparent" };
  }
}

/** One segment: its PR and state on hover ("#2221 Needs review"); a press opens it. */
function StackSegment({ theme, tip, tone, flex, onPress }: { theme: Theme; tip: string; tone: PrTone; flex: number; onPress?: () => void }) {
  const node = useTitle(tip);
  const style = { width: "100%" as const, height: 8, borderRadius: 2, borderWidth: 1.5, ...stackFill(theme.colors, tone) };
  return <View ref={node} collapsable={false} style={{ flex, minWidth: 10, height: 8 }}>
    {onPress
      ? <Pressable accessibilityRole="button" accessibilityLabel={tip} hitSlop={{ top: 10, bottom: 10 }} onPress={onPress} style={state => [style, hovered(state) ? { opacity: 0.7 } : null]} />
      : <View accessibilityLabel={tip} style={style} />}
  </View>;
}

/**
 * A stack card's bar: one segment per PR (invariant 65 folds a long stack's), base on the left, each filled with its
 * state; hover names it ("#2221 Needs review"), a press opens it. `words`: what each listed PR's row says.
 */
function StackBar({ theme, card, words, onOpen, width }: { theme: Theme; card: StackCard; words: ReadonlyMap<string, string>; onOpen?: (key: string) => void; width: number | "100%" }) {
  const tr = useText();
  const marks = barMarks(stackSegments(card));
  const wordOf = (key: string) => words.get(key) ?? (card.prs.find(p => prKey(p) === key)?.state === "MERGED" ? tr("prs.stack.mergedWord") : tr("prs.stack.member"));
  const tips = marks.map(m => m.count > 1 ? `${refOf(card.repo, m.from)}–${refOf(card.repo, m.to)} ${wordOf(m.key)}` : `${refOf(card.repo, m.number)} ${wordOf(m.key)}`);
  return <View accessibilityRole="progressbar" accessibilityLabel={`${stackProgress(card, tr)}: ${tips.join(", ")}`} accessibilityValue={{ min: 0, max: card.prs.length, now: card.merged }}
    style={{ flexDirection: "row", alignItems: "center", gap: 3, width }}>
    {marks.map((m, i) => <StackSegment key={m.key} theme={theme} tip={tips[i]!} tone={m.tone} flex={m.count} onPress={onOpen ? () => onOpen(m.key) : undefined} />)}
  </View>;
}

/**
 * One stack as a card (grouped): its header (name, repository on a mixed page, the stack bar, Merge and Copy stack),
 * the line that says what holds it ("Next to merge #3101 · Needs review"), then its PRs head first on one rail down to
 * the trunk, a run of merged PRs folded into one line above it (invariant 488). Each open PR is the page's own row
 * (`row`), with everything its section gave it.
 */
export function StackCardView({ theme, compact, section, card, mixed, now, row, onOpen, onMerge, mergeBusy }: {
  theme: Theme; compact: boolean; section: Section; card: StackCard; mixed: boolean; now: number;
  /** Draws one of the page's rows, with its place on the rail. */ row: (r: Row, first: boolean, rail: { up: boolean; down: boolean }) => ReactNode;
  /** Opens a PR in the pane (or the phone's PR screen), a member the list has no row for too. */ onOpen: (key: string) => void;
  onMerge: (key: string) => void; mergeBusy: boolean;
}) {
  const c = theme.colors; const tr = useText();
  const [expanded, setExpanded] = useState(false);
  const lines = cardLines(section, card, expanded);
  const merge = stackMergeLabel(card, tr);
  const blocker = card.blocker;
  const copy = <IconButton theme={theme} compact={compact} icon="Copy" label={tr("prs.stack.copy")} onPress={() => void runAction({ label: tr("prs.stack.copy"), run: () => copyText(stackLines(card.prs)), success: tr("prs.stack.copied"), failure: tr("prs.stack.copyFailed") })} />;
  const mergeButton = merge && card.merge ? <SmallButton theme={theme} compact={compact} title={merge} icon={compact ? undefined : "GitMerge"} spinning={mergeBusy} disabled={mergeBusy} onPress={() => onMerge(card.merge!.key)} /> : null;
  const words = new Map(section.rows.map(r => [r.key, r.word.text || tr("prs.stack.member")] as const));
  const name = <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1, minWidth: 0 }}>
    <Icon name="Layers" size={13} color={c.foregroundMuted} />
    <Text accessibilityRole="header" numberOfLines={1} style={{ flexShrink: 1, minWidth: 0, color: c.foreground, fontSize: compact ? 14 : 13, lineHeight: 18, fontWeight: "600" }}>{section.name}</Text>
    <Text numberOfLines={1} style={{ flexShrink: 0, color: c.foregroundMuted, fontSize: 12, lineHeight: 18, fontVariant: ["tabular-nums"] }}>{stackCounts(card, tr)}</Text>
    {mixed && <Text numberOfLines={1} style={{ flexShrink: 1, minWidth: 0, color: c.foregroundMuted, fontSize: 12, lineHeight: 18 }}>{card.repo}</Text>}
  </View>;
  const next = card.next ? <View style={{ flexDirection: "row", alignItems: "center", gap: 5, flex: 1, minWidth: 0 }}>
    <Icon name="ArrowDownToLine" size={12} color={c.foregroundMuted} />
    <Text numberOfLines={1} style={{ flexShrink: 1, minWidth: 0, fontSize: compact ? 13 : 12, lineHeight: 16, color: c.foregroundMuted }}>
      {`${tr("prs.stack.next")} `}<Text style={{ color: c.foreground, fontVariant: ["tabular-nums"] }}>{refOf(card.next.repo, card.next.number)}</Text>
      {blocker ? <Text>{" · "}<Text style={{ color: toneInk(c, blocker.tone) }}>{blocker.text}</Text></Text> : null}
    </Text>
  </View> : <View style={{ flex: 1 }} />;
  // Wide: the name, the bar, Merge and Copy on one line, what holds it under. Narrow (a phone, a slim pane): the name
  // and Copy, the bar across the card, then what holds it beside Merge, so no control wraps onto a line of its own.
  const header = <View style={{ gap: compact ? 8 : 6, paddingLeft: compact ? 16 : 12, paddingRight: compact ? 8 : 6, paddingTop: 8, paddingBottom: compact ? 10 : 8, backgroundColor: withAlpha(c.foregroundMuted, isLight(c) ? 0.04 : 0.06), borderBottomWidth: 1, borderBottomColor: c.border }}>
    {compact ? <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>{name}<View style={{ flex: 1 }} />{copy}</View>
      <View style={{ paddingRight: 8 }}><StackBar theme={theme} card={card} words={words} onOpen={onOpen} width="100%" /></View>
      {(card.next || mergeButton) && <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: mergeButton ? 44 : undefined }}>{next}{mergeButton}</View>}
    </> : <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 28 }}>
        {name}
        <View style={{ width: Math.min(220, 30 * card.prs.length), flexShrink: 1, marginLeft: 4 }}><StackBar theme={theme} card={card} words={words} width="100%" onOpen={onOpen} /></View>
        <View style={{ flex: 1, minWidth: 8 }} />
        {mergeButton}
        {copy}
      </View>
      {card.next && <View style={{ flexDirection: "row" }}>{next}</View>}
    </>}
  </View>;
  let drawnRows = 0;
  return <View accessibilityLabel={section.name} style={compact ? { marginTop: 10, borderTopWidth: 1, borderBottomWidth: 1, borderColor: c.border } : { borderWidth: 1, borderColor: c.border, borderRadius: 8, backgroundColor: c.surface0, overflow: "hidden" }}>
    {header}
    {lines.map((l, i) => {
      const up = i > 0;
      if (l.kind === "row") { const first = drawnRows++ === 0 && i === 0; return <View key={l.row.key}>{row(l.row, first, { up, down: true })}</View>; }
      return <QuietLine key={l.kind === "merged" ? "merged" : prKey(l.pr)} theme={theme} compact={compact} line={l} up={up} now={now} first={i === 0}
        onPress={() => l.kind === "merged" ? setExpanded(v => !v) : onOpen(prKey(l.pr))} />;
    })}
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: compact ? 16 : 12, minHeight: 26, borderTopWidth: 1, borderTopColor: c.border }}>
      <View pointerEvents="none" style={{ position: "absolute", left: RAIL_X - NODE / 2 + 1, top: 0, bottom: 0, width: NODE, alignItems: "center" }}>
        <View style={{ width: 2, height: 9, backgroundColor: withAlpha(c.foregroundMuted, isLight(c) ? 0.42 : 0.5) }} />
        <View style={{ width: 10, height: 2, borderRadius: 1, backgroundColor: c.foregroundMuted }} />
      </View>
      <Text style={{ marginLeft: compact ? 52 : 54, color: c.foregroundMuted, fontSize: 12, fontFamily: MONO }}>{card.trunk}</Text>
    </View>
  </View>;
}

/** A stack card's quiet line: an open member the list holds no row for, a merged PR, or the folded run of merged ones. */
function QuietLine({ theme, compact, line, up, now, first, onPress }: { theme: Theme; compact: boolean; line: Exclude<CardLine, { kind: "row" }>; up: boolean; now: number; first: boolean; onPress: () => void }) {
  const c = theme.colors; const tr = useText();
  const merged = line.kind === "merged" || line.pr.state === "MERGED";
  const label = line.kind === "merged"
    ? tr(line.expanded ? "prs.stack.hideMergedLabel" : "prs.stack.mergedLabel", { count: line.count })
    : `${refOf(line.pr.repo, line.pr.number)} ${line.pr.title}`;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={line.kind === "merged" ? { expanded: line.expanded } : undefined} onPress={onPress}
    style={state => ({ ...focusRing(focused(state), c, true), flexDirection: "row", alignItems: "center", gap: 8, minHeight: compact ? 44 : 32, paddingLeft: compact ? 16 : 12, paddingRight: compact ? 16 : 12, borderTopWidth: first ? 0 : 1, borderTopColor: c.border, backgroundColor: hovered(state) ? c.surface1 : "transparent" })}>
    <RailMark theme={theme} up={up} down merged={merged} />
    <View style={{ marginLeft: compact ? 52 : 54, flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 6 }}>
      {line.kind === "merged"
        ? <><Text numberOfLines={1} style={{ color: c.foregroundMuted, fontSize: compact ? 14 : 12 }}>{tr(line.expanded ? "prs.stack.hideMerged" : "prs.stack.merged", { count: line.count })}</Text>
          <Icon name={line.expanded ? "ChevronUp" : "ChevronDown"} size={12} color={c.foregroundMuted} /></>
        : <>
          <Text numberOfLines={1} style={{ flex: 1, minWidth: 0, color: c.foregroundMuted, fontSize: compact ? 14 : 12 }}>
            <Text style={{ fontVariant: ["tabular-nums"] }}>{`${refOf(line.pr.repo, line.pr.number)} `}</Text>{line.pr.title}
          </Text>
          <Text style={{ color: toneInk(c, merged ? "merged" : "muted"), fontSize: 12 }}>{merged ? tr("prs.stack.mergedWord") : tr("prs.stack.member")}</Text>
          {!compact && <Text style={{ minWidth: 28, textAlign: "right", color: c.foregroundMuted, fontSize: 12, fontVariant: ["tabular-nums"] }}>{age(line.pr, now)}</Text>}
        </>}
    </View>
  </Pressable>;
}
