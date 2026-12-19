// Type-to-filter for a long pick list (invariant 866, `a-long-list-is-searchable`): one hook and one field that the
// Pull requests page's repository menu (`RepoMenu`) and Dispatch's pickers (`Choices`) share. Past SEARCH_ABOVE rows
// a search field sits at the top, focused when the list opens; it matches the row's words (owner or repository name,
// case-insensitive), the arrows and Enter pick, and Escape clears the query, then closes. The query is never saved.
import { useEffect, useRef, useState } from "react";
import { Platform, View } from "react-native";
import { Icon } from "@getpaseo/plugin/client/ui";
import { Field } from "./field";
import { Text } from "./text";
import { useText } from "./i18n";
import type { Colors } from "./theme";
import { PICK_SEARCH_MARK, filterPicks, pickKey, showsSearch, startAt } from "../shared/pick-list";

/** One row of a pick list: `pinned` always shows (All repositories), `on` is the current choice. */
export type PickRow<K> = { key: K; label: string; on?: boolean; pinned?: boolean };

type KeyPress = { nativeEvent: { key: string; isComposing?: boolean; keyCode?: number }; preventDefault?(): void; stopPropagation?(): void };
type Focusable = { focus?(): void } | null;

/**
 * The list's query and highlight. `shown` is what the query leaves, in order; `active` indexes it. `onKey` takes a key
 * from the field (or a menu's own listener) and returns true when it used it.
 */
export function usePickList<K, R extends PickRow<K>>(rows: readonly R[], { onPick, onClose }: { onPick: (key: K) => void; onClose: () => void }) {
  const searchable = showsSearch(rows.filter(r => !r.pinned).length);
  const [query, setQueryRaw] = useState("");
  const shown = searchable ? filterPicks(rows, query) : [...rows];
  const [active, setActive] = useState(() => startAt(rows, ""));
  const setQuery = (q: string) => { setQueryRaw(q); setActive(startAt(searchable ? filterPicks(rows, q) : rows, q)); };
  const onKey = (key: string): boolean => {
    const r = pickKey(key, { active: Math.min(active, shown.length - 1), query, count: shown.length });
    if (r.act === "pick") { const row = shown[r.active]; if (row) onPick(row.key); return true; }
    if (r.act === "close") { onClose(); return key !== "Tab"; }
    if (r.query !== query) { setQuery(r.query); return true; }
    if (r.active !== active) { setActive(r.active); return true; }
    return key === "Enter" || key === "Escape";
  };
  return { searchable, query, setQuery, shown, active: Math.min(active, shown.length - 1), setActive, onKey };
}

/** The search field at the top of a long list. It takes focus when it mounts (web), and its keys drive the list. */
export function PickSearch({ c, compact, value, onChange, onKey, count }: {
  c: Colors; compact: boolean; value: string; onChange: (q: string) => void; onKey: (key: string) => boolean; count: number;
}) {
  const tr = useText();
  const field = useRef<Focusable>(null);
  const [focused, setFocused] = useState(false);
  useEffect(() => { if (Platform.OS === "web") setTimeout(() => field.current?.focus?.(), 0); }, []);
  const key = (e: KeyPress) => {
    // An IME's confirming Enter (isComposing, or keyCode 229) only commits the candidate: the list never acts on it.
    if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
    const k = e.nativeEvent.key;
    if (!["ArrowDown", "ArrowUp", "Enter", "Escape", "Tab"].includes(k) && !(k === "Home" || k === "End")) return;
    // Home and End move the caret while there is a query; on an empty field they jump the list.
    if ((k === "Home" || k === "End") && value) return;
    if (onKey(k)) { e.preventDefault?.(); e.stopPropagation?.(); }
  };
  return <View style={{ gap: 4, paddingHorizontal: 4, paddingTop: 4, paddingBottom: 6 }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: compact ? 44 : 32, paddingHorizontal: 8, borderRadius: 6, borderWidth: 1, borderColor: focused ? c.accent : c.border, backgroundColor: c.surface0 }}>
      <Icon name="Search" size={13} color={c.foregroundMuted} />
      <Field {...(PICK_SEARCH_MARK as object)} ref={field as never} value={value} onChangeText={onChange} onKeyPress={key as never} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} accessibilityLabel={tr("common.pick.searchLabel")} placeholder={tr("common.pick.search")} placeholderTextColor={c.foregroundMuted}
        autoCapitalize="none" autoCorrect={false} blurOnSubmit={false} returnKeyType="done"
        // A phone's Done key (no key events there) picks the highlighted row; on the web Enter came through onKeyPress.
        onSubmitEditing={() => { if (Platform.OS !== "web") onKey("Enter"); }}
        style={{ flex: 1, minWidth: 0, color: c.foreground, fontSize: compact ? 15 : 13, paddingVertical: 4, ...(Platform.OS === "web" ? { outlineStyle: "none" } as object : {}) }} />
    </View>
    {!!value && !count && <Text accessibilityLiveRegion="polite" style={{ color: c.foregroundMuted, fontSize: 12, paddingHorizontal: 4 }}>{tr("common.pick.none", { query: value.trim() })}</Text>}
  </View>;
}
