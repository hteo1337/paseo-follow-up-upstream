import { useState } from "react";
import { View } from "react-native";
import { Text } from "./text";
import { Button, Card, errorText, text, type Theme } from "./kit";
import { meetingDetail, differWords, fieldWords, keepSettings, meetingLine, offerReason } from "../shared/settings-sync";
import { chooseSettingsHost, useSettingsSyncState } from "./settings-sync";
import { useText } from "./i18n";

/**
 * The first meeting (your-settings-are-the-same-on-every-host, invariant 481): two hosts whose settings were set
 * differently before Follow-up kept them the same. Shown once, on Settings and on Home, until a host is picked (here, or
 * by an agent's `use_host_settings`); nothing is copied until then. The first button is the host with most tracked
 * workspaces. With one host, or nothing different, it draws nothing.
 */
export function SettingsMeetingCard({ theme, compact, inset = true }: { theme: Theme; compact: boolean; inset?: boolean }) {
  const state = useSettingsSyncState();
  const tr = useText();
  // A short list is the decision's evidence: open by default; a long one opens on See what differs.
  const [opened, setOpen] = useState<boolean | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!state.unsettled.length || state.offer.length < 2) return null;
  const c = theme.colors; const t = text(c, compact);
  const labels = state.offer.map(o => o.label);
  const open = opened ?? state.unsettled.length <= 3;
  const [first, second] = state.offer;
  const reason = first && second && first.tracked > second.tracked ? offerReason(first.label, tr) : null;
  const pick = (hostId: string) => { setBusy(hostId); setError(null); void chooseSettingsHost(hostId).catch(e => setError(errorText(e))).finally(() => setBusy(null)); };
  return <Card theme={theme} icon="Settings" title={tr("settings.sync.title")} tone="attention" compact={compact} style={inset ? undefined : { marginHorizontal: 0 }}>
    <View testID="follow-up-settings-meeting" style={{ paddingHorizontal: compact ? 14 : 12, paddingBottom: 12, gap: 8 }}>
      <Text style={t.body}>{meetingLine(labels, state.unsettled.length, tr)}</Text>
      <Text style={t.meta}>{state.pending ? tr("settings.sync.waiting") : meetingDetail(tr)}</Text>
      {open && <View testID="follow-up-settings-meeting-list" style={{ gap: 6 }}>
        {state.unsettled.map(d => { const words = differWords(d.values.map(v => v.value), tr); return <View key={d.key} style={{ gap: 2 }}>
          <Text style={[t.body, { color: c.foreground }]}>{fieldWords(d.key, tr)}</Text>
          {d.values.map((v, i) => <View key={v.hostId} style={{ flexDirection: "row", gap: 8 }}>
            <Text style={[t.meta, { minWidth: 72 }]}>{v.label}</Text>
            <Text style={[t.meta, { color: c.foreground, flexShrink: 1, fontVariant: ["tabular-nums"] }]}>{words[i]}</Text>
          </View>)}
        </View>; })}
      </View>}
      <View style={{ flexDirection: compact ? "column" : "row", flexWrap: "wrap", gap: 8, alignItems: compact ? "stretch" : "center" }}>
        {state.offer.map((o, i) => <Button key={o.hostId} testID={`follow-up-settings-use-${o.hostId}`} theme={theme} compact={compact} kind={i === 0 ? "primary" : "secondary"} grow={compact}
          title={keepSettings(o.label, tr)} loading={busy === o.hostId} disabled={!!busy || state.pending} onPress={() => pick(o.hostId)} />)}
        {state.unsettled.length > 3 && <Button testID="follow-up-settings-meeting-details" theme={theme} compact={compact} kind="ghost" icon={open ? "ChevronUp" : "ChevronDown"}
          title={open ? tr("settings.sync.hide") : tr("settings.sync.show", { count: state.unsettled.length })} accessibilityHint={open ? tr("settings.sync.hideHint") : tr("settings.sync.showHint")} onPress={() => setOpen(!open)} />}
      </View>
      {!!reason && <Text style={t.meta}>{reason}</Text>}
      {!!error && <Text style={[t.meta, { color: c.statusWarning }]}>{error}</Text>}
    </View>
  </Card>;
}
