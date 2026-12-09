import { useState } from "react";
import { View } from "react-native";
import { Icon } from "@getpaseo/plugin/client/ui";
import { Pressable, Text } from "./text";
import { focusRing, text, type Theme } from "./kit";
import { LinkedGlyph } from "./linked";
import { FloatingSurface } from "./floating-surface";
import { resourceStrip, STRIP_GAP, type StripItem, type StripKind } from "../shared/resource-strip";
import type { LinkedKind } from "../shared/linked";

/** What the strip draws per item: its name and, for an issue, its key. */
export type StripEntry = StripItem & { name: string; tag: string | null };

const KIND_WORDS: Record<LinkedKind, [string, string]> = {
  linear: ["Linear issue", "Linear issues"], slack: ["Slack thread", "Slack threads"], artifact: ["artifact", "artifacts"],
  doc: ["doc", "docs"], issue: ["GitHub issue", "GitHub issues"], link: ["link", "links"],
};
const kindWords = (kind: LinkedKind, n: number) => `${n} ${KIND_WORDS[kind][n === 1 ? 0 : 1]}`;

/**
 * The resources strip (invariant 349), the old view's references line on every board: "Spec ↗" opens the spec, then one
 * mark and count per source kind. A kind with one item opens it; with more, a short list (name and key) whose rows
 * open each item, and a Resources link to the whole section. One line: kinds that don't fit fold into "+N", which opens
 * the section. The fold is `resourceStrip`'s, fitted to the row's measured width.
 */
export function ResourceStrip({ items, theme, compact, onOpen, onSection, all = false }: {
  items: readonly StripEntry[]; theme: Theme; compact: boolean; onOpen: (key: string) => void; onSection: () => void;
  /** Without an index beside the board (the side panel, a phone): a last quiet button to the whole Resources list. */
  all?: boolean;
}) {
  const c = theme.colors; const t = text(c, compact);
  const [width, setWidth] = useState<number | null>(null);
  const [open, setOpen] = useState<LinkedKind | null>(null);
  const allW = compact ? 44 : 28;
  const strip = resourceStrip(items, width == null ? null : all ? width - allW - STRIP_GAP : width, { phone: compact });
  if (!strip.spec && !strip.kinds.length && !strip.folded.length) return null;
  const h = compact ? 36 : 26;
  const count = { color: c.foreground, fontSize: 12, lineHeight: 16, fontWeight: "600" as const, fontVariant: ["tabular-nums" as const] };
  const pill = (pressed: boolean, hov: boolean, focused: boolean | undefined, active = false) => ({
    ...focusRing(focused, c, true), flexDirection: "row" as const, alignItems: "center" as const, gap: 5, height: h, paddingHorizontal: compact ? 10 : 8,
    borderRadius: 999, borderWidth: 1, borderColor: c.border, backgroundColor: pressed || active ? c.surface2 : hov ? c.surface1 : "transparent",
  });
  type S = { pressed: boolean; hovered?: boolean; focused?: boolean };
  const pick = (k: StripKind<StripEntry>) => () => k.items.length === 1 ? onOpen(k.items[0]!.key) : setOpen(o => o === k.kind ? null : k.kind);
  return <View testID="follow-up-board-resources" onLayout={e => { const w = Math.floor(e.nativeEvent.layout.width); setWidth(o => o === w ? o : w); }}
    style={{ flexDirection: "row", flexWrap: "nowrap", alignItems: "center", gap: STRIP_GAP, overflow: "hidden", minWidth: 0 }}>
    {strip.spec && <Pressable accessibilityRole="link" accessibilityLabel={`Open the spec: ${(strip.spec as StripEntry).name}`} onPress={() => onOpen(strip.spec!.key)}
      style={s => pill(s.pressed, !!(s as S).hovered, (s as S).focused)}>
      <Icon name="FileText" size={compact ? 14 : 12} color={c.foregroundMuted} />
      <Text numberOfLines={1} style={count}>Spec</Text>
      <Icon name="ArrowUpRight" size={compact ? 13 : 11} color={c.foregroundMuted} />
    </Pressable>}
    {strip.kinds.map(k => <View key={k.kind}>
      <Pressable accessibilityRole="button" accessibilityLabel={k.items.length === 1 ? `${KIND_WORDS[k.kind][0]}: ${k.items[0]!.name}, opens it` : `${kindWords(k.kind, k.items.length)}, lists them`}
        onPress={pick(k)} style={s => pill(s.pressed, !!(s as S).hovered, (s as S).focused, open === k.kind)}>
        <LinkedGlyph glyph={{ type: "kind", kind: k.kind }} colors={c} size={14} />
        <Text style={count}>{k.items.length}</Text>
      </Pressable>
      {open === k.kind && <FloatingSurface side="below" width={compact ? 300 : 280} label={kindWords(k.kind, k.items.length)} onClose={() => setOpen(null)}
        style={{ padding: 4, borderRadius: 8, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface1, shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 12, maxHeight: 360 }}>
        {k.items.map(i => <Pressable key={i.key} accessibilityRole="link" accessibilityLabel={`${i.name}${i.tag ? `, ${i.tag}` : ""}, opens it`} onPress={() => { setOpen(null); onOpen(i.key); }}
          style={s => ({ ...focusRing((s as S).focused, c, true), flexDirection: "row", alignItems: "center", gap: 8, minHeight: compact ? 44 : 32, paddingHorizontal: 8, borderRadius: 6,
            backgroundColor: s.pressed || (s as S).hovered ? c.surface2 : "transparent" })}>
          <LinkedGlyph glyph={{ type: "kind", kind: k.kind }} colors={c} size={14} />
          <Text numberOfLines={1} style={[t.body, { flex: 1, minWidth: 0 }]}>{i.name}</Text>
          {!!i.tag && <Text numberOfLines={1} style={[t.meta, { fontVariant: ["tabular-nums"] }]}>{i.tag}</Text>}
        </Pressable>)}
        <View style={{ height: 1, backgroundColor: c.border, marginVertical: 4, marginHorizontal: 4 }} />
        <Pressable accessibilityRole="button" accessibilityLabel="Resources, the whole list" onPress={() => { setOpen(null); onSection(); }}
          style={s => ({ ...focusRing((s as S).focused, c, true), flexDirection: "row", alignItems: "center", gap: 8, minHeight: compact ? 44 : 32, paddingHorizontal: 8, borderRadius: 6,
            backgroundColor: s.pressed || (s as S).hovered ? c.surface2 : "transparent" })}>
          <Text style={[t.meta, { flex: 1 }]}>Resources</Text>
          <Icon name="ChevronRight" size={14} color={c.foregroundMuted} />
        </Pressable>
      </FloatingSurface>}
    </View>)}
    {strip.more > 0 && <Pressable accessibilityRole="button" accessibilityLabel={`${strip.more} more: ${strip.folded.map(k => kindWords(k.kind, k.items.length)).join(", ")}. Opens Resources`}
      onPress={onSection} style={s => pill(s.pressed, !!(s as S).hovered, (s as S).focused)}>
      <Text style={[count, { color: c.foregroundMuted }]}>+{strip.more}</Text>
    </Pressable>}
    {all && <Pressable accessibilityRole="button" accessibilityLabel="Resources, the whole list" onPress={onSection}
      style={s => ({ ...focusRing((s as S).focused, c, true), width: allW, height: h, alignItems: "center", justifyContent: "center", borderRadius: 999,
        backgroundColor: s.pressed ? c.surface2 : (s as S).hovered ? c.surface1 : "transparent" })}>
      <Icon name="ChevronRight" size={14} color={c.foregroundMuted} />
    </Pressable>}
  </View>;
}
