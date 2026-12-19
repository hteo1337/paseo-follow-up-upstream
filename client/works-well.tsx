import { useRef } from "react";
import { Image, Platform, View } from "react-native";
import { useRoutedRpc as useRpc } from "./fleet";
import { Icon, SettingsSection, copyText, useToast } from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { installRecommendedRpc, worksWellRpc } from "../shared/contracts";
import { recommendedById, worksWellCards, worksWellLine, worksWellPolls, type WorksWellPlugin, type WorksWellView } from "../shared/works-well";
import { Button, IconButton, errorText, text, type Theme } from "./kit";
import { useText } from "./i18n";
import { openLink } from "./open-link";
import { SkeletonText, Spinner, skeletonColor } from "./motion";
import { Text } from "./text";
import { raised } from "./theme";

/**
 * Works well with (`works-well-with-is-optional`, shared/works-well.ts): one list, the same on setup's last step and in
 * Settings → General. A card per recommended plugin that isn't installed: its icon and name, what it adds with
 * Follow-up, its state, and Install (Paseo's own plugin install) or the command. A plugin already installed when the
 * list opened never shows; one installed from here reads Installed until the page closes.
 *
 * Read when it mounts, never on a timer, except every 2 s while an install it started runs, and a few times while
 * Paseo's plugin list reads unknown (a slow first read fills in on the next).
 */

export const worksWellKey = ["follow-up", "works-well"];
const POLL_MS = 2_000;
const mono = Platform.OS === "ios" ? "Menlo" : "ui-monospace, SFMono-Regular, Menlo, monospace";

/** Reads in a row that came back `unknown` (worksWellPolls bounds the re-reads). */
let unknownReads = 0;

export function useWorksWell() {
  const read = useRpc(worksWellRpc);
  return useQuery({
    queryKey: worksWellKey, staleTime: 0, refetchOnWindowFocus: true, retry: false,
    queryFn: async () => { const v = await read({}); unknownReads = v.plugins.some(p => p.state === "unknown") ? unknownReads + 1 : 0; return v; },
    refetchInterval: q => worksWellPolls(q.state.data as WorksWellView | undefined, unknownReads) ? POLL_MS : false,
  });
}

/** The ids installed from this mount: absent or installing when first seen, so their Installed state stays in view. */
function useInstalledHere(view: WorksWellView | undefined): Set<string> {
  const seen = useRef(new Set<string>());
  for (const p of view?.plugins ?? []) if (p.state === "absent" || p.state === "installing") seen.current.add(p.id);
  return seen.current;
}

function PluginCard({ theme, compact, plugin, canInstall, first, busy, onInstall }: { theme: Theme; compact: boolean; plugin: WorksWellPlugin; canInstall: boolean; first: boolean; busy: boolean; onInstall: () => void }) {
  const c = theme.colors; const t = text(c, compact); const tr = useText(); const toast = useToast();
  const info = recommendedById(plugin.id);
  const line = worksWellLine(plugin, tr);
  const color = line?.tone === "success" ? c.statusSuccess : line?.tone === "warning" ? c.statusWarning : c.foregroundMuted;
  const spinning = plugin.state === "installing";
  const copy = (command: string) => { void copyText(command).then(() => toast.show(tr("onboarding.worksWell.copied"), { variant: "success" }), () => toast.error(tr("onboarding.worksWell.copyFailed"))); };
  return <View style={{ flexDirection: "row", gap: 12, paddingHorizontal: compact ? 14 : 16, paddingVertical: 14, borderTopWidth: first ? 0 : 1, borderTopColor: c.border }}>
    <View style={{ width: 36, height: 36, borderRadius: 8, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: c.surface2 }}>
      {info && <Icon name={info.icon} size={18} color={c.foregroundMuted} />}
      {info && <Image accessibilityIgnoresInvertColors source={{ uri: info.image }} style={{ position: "absolute", width: 36, height: 36 }} />}
    </View>
    <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
      <View style={{ gap: 2 }}>
        <Text style={t.label}>{plugin.name}</Text>
        <Text style={t.meta}>{info ? tr(info.lineKey) : plugin.line}</Text>
      </View>
      {line && <View accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        {spinning ? <Spinner color={c.foregroundMuted} size={14} /> : <Icon name={line.tone === "success" ? "CircleCheck" : line.tone === "warning" ? "CircleAlert" : "CircleDashed"} size={14} color={color} />}
        <Text style={[t.meta, { flex: 1, color: line.tone === "success" ? c.foreground : t.meta.color }]}>{line.text}</Text>
      </View>}
      {plugin.state === "absent" && info && (canInstall
        ? <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            <Button theme={theme} compact={compact} kind="secondary" icon="Download" title={tr("onboarding.worksWell.install")} loading={busy}
              accessibilityLabel={`${tr("onboarding.worksWell.install")} ${plugin.name}`} accessibilityHint={tr("onboarding.worksWell.installHint", { name: plugin.name })} onPress={onInstall} />
            <Button theme={theme} compact={compact} kind="ghost" icon="ExternalLink" title={tr("onboarding.worksWell.source")} accessibilityLabel={tr("onboarding.worksWell.sourceLabel", { name: plugin.name })}
              onPress={() => { void openLink(info.url).catch(() => undefined); }} />
        </View>
        : <View style={{ gap: 4 }}>
          <Text style={t.meta}>{tr("onboarding.worksWell.runCommand")}</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", maxWidth: "100%", paddingLeft: 10, borderRadius: 6, backgroundColor: c.surface2 }}>
            <Text selectable numberOfLines={1} style={{ flexShrink: 1, color: c.foreground, fontSize: 12, lineHeight: 17, fontFamily: mono }}>{info.command}</Text>
            <IconButton theme={theme} compact={compact} icon="Copy" label={tr("onboarding.worksWell.copy", { command: info.command })} onPress={() => copy(info.command)} />
          </View>
        </View>)}
    </View>
  </View>;
}

/** The list: one card per plugin to show, framed like setup's other panels. Draws nothing once there is none. */
export function WorksWellList({ theme, compact }: { theme: Theme; compact: boolean }) {
  const c = theme.colors; const t = text(c, compact); const tr = useText(); const toast = useToast();
  const state = useWorksWell(); const cache = useQueryClient();
  const act = useRpc(installRecommendedRpc);
  const install = useMutation({ mutationFn: (pluginId: string) => act({ pluginId: pluginId as never }), onSuccess: v => cache.setQueryData(worksWellKey, v), onError: e => toast.error(errorText(e)) });
  const here = useInstalledHere(state.data);
  const cards = worksWellCards(state.data, here);
  if (state.isPending) return <View style={{ ...raised(c), borderRadius: 10, backgroundColor: c.surface1, padding: 16 }}>
    <SkeletonText lines={2} lineHeight={t.meta.lineHeight} color={skeletonColor(c)} widths={["38%", "86%"]} label={tr("onboarding.worksWell.checking")} />
  </View>;
  if (state.error) return <Text accessibilityRole="alert" style={[t.meta, { color: c.statusDanger }]}>{errorText(state.error)}</Text>;
  if (!cards.length) return null;
  return <View style={{ ...raised(c), borderRadius: 10, backgroundColor: c.surface1, overflow: "hidden" }}>
    {cards.map((p, i) => <PluginCard key={p.id} theme={theme} compact={compact} plugin={p} canInstall={!!state.data?.canInstall} first={i === 0}
      busy={install.isPending && install.variables === p.id} onInstall={() => install.mutate(p.id)} />)}
  </View>;
}

/** Settings → General's section: the same list, gone once both plugins were installed before Settings opened. */
export function WorksWellSection({ theme, compact }: { theme: Theme; compact: boolean }) {
  const tr = useText();
  const state = useWorksWell();
  const here = useInstalledHere(state.data);
  if (state.data && !worksWellCards(state.data, here).length) return null;
  return <SettingsSection title={tr("onboarding.worksWell.title")} info={tr("onboarding.worksWell.lead")}>
    <WorksWellList theme={theme} compact={compact} />
  </SettingsSection>;
}
