import { useState } from "react";
import { View } from "react-native";
import { useSettings, type PluginClientContext, type PluginTimelineItemProps } from "@getpaseo/plugin/client";
import { Icon, useToast } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { agentSettingsRpc } from "../shared/contracts";
import { displayPreferences } from "../shared/display";
import { READ_WORD } from "../shared/read";
import type { SettingsCategory } from "../shared/settings-nav";
import { TOOLS_OFF_KIND, TOOLS_OFF_VERSION, toolsOffCardSchema, toolsOffCardView, toolsOffNotice, type ToolsOffCard } from "../shared/tools-off";
import { Button, errorText, type Theme } from "./kit";
import { TimelineCard } from "./timeline-card";
import { useRoutedRpc } from "./fleet";
import { Text } from "./text";
import { RunNoticeView } from "./updates";
import { useChatCardsOn } from "./display-store";
import { useText } from "./i18n";

/**
 * Where the developer looks when an agent opened without Follow-up's tools (tools-off-shows-where-you-look): Home's
 * notice and the card in that agent's chat (shared/tools-off.ts). Got it on either writes Display `notices_seen[key]`,
 * so both close; an agent closes them with `set_display` (agent parity).
 */
export const toolsOffQueryKey = ["follow-up", "tools-off"];

function useToolsOff() {
  const read = useRoutedRpc(agentSettingsRpc);
  return useQuery({ queryKey: toolsOffQueryKey, queryFn: async () => (await read({ catalog: false })).toolsOff ?? [], staleTime: 60_000, refetchInterval: 60_000 });
}
/**
 * Got it: `notices_seen[key]` merged into Display, shown closed at once and back with a toast if the save fails. Paseo's
 * save resolves false (a revision conflict, a failed write) rather than throwing: that is a failure too, and it reloads
 * Display so the next Read saves on the current revision.
 */
function useGotIt() {
  const display = useSettings(displayPreferences);
  const toast = useToast();
  const [closed, setClosed] = useState<string | null>(null);
  const seen = display.status === "ready" ? display.values.notices_seen : undefined;
  const gotIt = (key: string) => {
    if (display.status !== "ready") return;
    setClosed(key);
    const failed = (why: string) => { setClosed(null); toast.error(`Couldn't save that: ${why}`); void display.reload(); };
    void Promise.resolve(display.save({ ...display.values, notices_seen: { ...display.values.notices_seen, [key]: new Date().toISOString().slice(0, 10) } }, display.revision))
      .then(ok => { if (!ok) failed(display.saveError ?? "Display changed elsewhere; try again"); }, error => failed(errorText(error)));
  };
  return { ready: display.status === "ready", seen: closed ? { ...seen, [closed]: "now" } : seen, gotIt };
}

/** Home's notice, in the slot the other one-time notices use (after Progress's). */
export function ToolsOffNotice({ theme, compact, openSettings }: { theme: Theme; compact: boolean; openSettings: (category?: SettingsCategory) => void }) {
  const rows = useToolsOff(); const tr = useText();
  const { ready, seen, gotIt } = useGotIt();
  if (!ready) return null;
  const n = toolsOffNotice(rows.data, seen, tr);
  if (!n) return null;
  return <RunNoticeView notice={n} theme={theme} compact={compact} onSettings={() => openSettings("agents")} onGotIt={() => gotIt(n.key)} />;
}

/** The card in that agent's chat: the same words, Settings and Got it. */
function ToolsOffCardView({ card, theme, compact, openSettings }: { card: ToolsOffCard; theme: Theme; compact: boolean; openSettings: (category?: SettingsCategory) => void }) {
  const tr = useText();
  const { ready, seen, gotIt } = useGotIt();
  if (!ready) return null;
  const view = toolsOffCardView(card, seen, tr);
  if (!view) return null;
  const c = theme.colors;
  return <View testID="follow-up-tools-off-card" style={{ paddingVertical: 4 }}>
    <TimelineCard theme={theme} compact={compact} glyph={<Icon name="CircleAlert" size={15} color={c.statusWarning} />} edge={c.statusWarning}
      title={view.title} strong onPress={null} label={view.title}>
      <View style={{ gap: 8, marginTop: 2 }}>
        <Text style={{ color: c.foregroundMuted, fontSize: 12, lineHeight: 17 }}>{view.detail}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Button title={tr("settings.toolPolicy.notice.settings")} theme={theme} compact={compact} accessibilityLabel={tr("settings.toolPolicy.notice.settingsLabel", { title: view.title })} onPress={() => openSettings("agents")} />
          <Button title={READ_WORD} kind="ghost" theme={theme} compact={compact} accessibilityLabel={`${READ_WORD}: ${view.title}`} onPress={() => gotIt(card.key)} />
        </View>
      </View>
    </TimelineCard>
  </View>;
}

export function contributeToolsOffCard(client: PluginClientContext, deps: { openSettings: (category?: SettingsCategory) => void }) {
  // Cards in chats off (off-means-fully-off): a card appended before stays in the timeline, drawn as nothing.
  const Component = ({ item, theme, layout }: PluginTimelineItemProps<ToolsOffCard>) => useChatCardsOn()
    ? <ToolsOffCardView card={item.data} theme={theme as Theme} compact={!!layout?.compact} openSettings={deps.openSettings} /> : null;
  return client.addTimelineRenderer({ kind: TOOLS_OFF_KIND, version: TOOLS_OFF_VERSION, schema: toolsOffCardSchema, Component });
}
