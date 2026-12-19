import { english, type Tr } from "../shared/i18n";
import { useText } from "./i18n";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { WithFleet } from "./fleet-view";
import { Animated, Easing, Image, View } from "react-native";
import { useSettings } from "@getpaseo/plugin/client";
import type { PluginClientContext, PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { Icon, SettingsCard, SettingsSwitch } from "@getpaseo/plugin/client/ui";
import { Pressable, Text } from "./text";
import { displayPreferences, followUpRowOn } from "../shared/display";
import { displayValues } from "./display-store";
import { subscribeDisplay } from "./display-store";
import { sidebarVisibility } from "./sidebar-visibility";
import { featureOnNow } from "./features";
import { useHomeCounts, type HomeSources } from "./home-data";
import { selectSidebarView, useSidebarViewActive, useSidebarViewOffered, useSidebarViewSelectable } from "./inbox";
import { Button, Glyph } from "./kit";
import { isLight } from "./theme";
import { SIDEBAR_SETUP_IMAGE, SIDEBAR_SETUP_PLACE, sidebarSetupShown, sidebarSetupWay } from "../shared/sidebar-setup";
import { useReducedMotion } from "./motion";
import { FOLLOW_UP_ICON } from "./follow-up-icon";
import { EndMark, OwnedSidebarRow } from "./sidebar-mark";
import { NEW_NAME } from "../shared/new-name";
import { MODE } from "../shared/catch-up";
import { ROW_ICONS, type RowIcon, SIDEBAR_CARD_ROWS, catchUpRowOn, countRow, oneRowOn, ownedTitle, rowRegistered, sidebarBadges } from "../shared/sidebar-rows";
import { PRS_NAME } from "../shared/pr-inbox";
import type { Theme } from "./kit";
import { hoverTitle } from "./hover-title";

/**
 * Follow-up's sidebar rows (invariants 332 and 333): Follow-up (Home), Catch up and Dispatch, each its own Display
 * switch, all three in one card under Settings → Chats & display → In the sidebar. Paseo owns their order and a
 * per-device hide (its Settings → Sidebar), which it lists by title with one shared icon, so each title names Follow-up
 * (`ownedTitle`) and each row draws an icon of its own (`ROW_ICONS`). The Needs-you count sits on one row: Catch up
 * while its row is on, Follow-up's otherwise (`countRow`).
 */

/** Live Display read for components (null until read). */
export function useDisplayNow() {
  return useSyncExternalStore(subscribeDisplay, displayValues, () => null);
}

/** The sidebar's count badge: the same pill on whichever row carries it. */
export function CountBadge({ theme, count, label }: { theme: PluginSidebarItemProps["theme"]; count: number; label: string }) {
  const c = theme.colors;
  return <View accessibilityLabel={label} style={{ minWidth: 18, height: 18, paddingHorizontal: 5, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: c.statusWarning }}>
    <Text style={{ color: c.surface0, fontSize: 11, lineHeight: 14, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{count}</Text>
  </View>;
}

/**
 * Settings in one press from Follow-up's sidebar row. It sits in the row's trailing slot, so it presses on its own and
 * never opens Home under it; a phone gets a larger target.
 */
export function SidebarGear({ theme, compact, onPress }: { theme: PluginSidebarItemProps["theme"]; compact: boolean; onPress: () => void }) {
  const tr = useText();
  const c = theme.colors;
  return <Pressable {...hoverTitle(tr("app.sidebarRows.followUpSettings"))} accessibilityRole="button" accessibilityLabel={tr("app.sidebarRows.followUpSettings")} hitSlop={compact ? 10 : 4} onPress={onPress}
    style={state => ({ alignItems: "center", justifyContent: "center", width: compact ? 28 : 20, height: compact ? 28 : 20, borderRadius: 4, backgroundColor: (state as { hovered?: boolean }).hovered ? c.surface2 : "transparent" })}>
    <Icon name="Settings" size={compact ? 16 : 13} color={c.foregroundMuted} />
  </Pressable>;
}

function CatchUpRow(sources: HomeSources, screenId: string, open: () => void) {
  // With two hosts or more the count is every host's (one-needs-you-number-fleet-wide, invariant 402).
  const noOpen = () => undefined;
  const Row = ({ currentScreen, theme, counted }: PluginSidebarItemProps & { counted: HomeSources }) => {
    const tr = useText();
    const count = useHomeCounts(counted).needs;
    const inSidebarView = useSidebarViewActive();
    const active = currentScreen?.screenId === screenId && (currentScreen.params as Record<string, unknown> | undefined)?.view === "catchup";
    // Nothing new: the row stays and opens Catch up's "Nothing needs you" end; only the count goes.
    const shown = sidebarBadges({ needs: count, review: 0, reviewOverDay: false, inSidebarView, catchUp: true }).catchUp;
    return <OwnedSidebarRow theme={theme} icon={ROW_ICONS.catchUp} label={MODE.name} active={active} onPress={open}
      trailing={shown ? <CountBadge theme={theme} count={count} label={tr("app.sidebarRows.toCatchUpOn", { count: count })} /> : undefined} />;
  };
  return function FollowCatchUpRow(props: PluginSidebarItemProps) {
    return <WithFleet own={sources} openView={noOpen} dockSide={noOpen}>{f => <Row {...props} counted={f.sources} />}</WithFleet>;
  };
}

/** Home's sources, for Settings' picture to count what the sidebar counts (invariant 333). */
let countSources: HomeSources | null = null;

/**
 * The Catch up row: registered while `enable_catch_up_sidebar_row` is on (unreadable means on), live on every device.
 * Off removes only the row: Home's Catch up button and ⌘K's Catch up never read it.
 */
export function contributeCatchUpRow(client: Pick<PluginClientContext, "addSidebarHeaderItem">, sources: HomeSources, screenId: string, open: () => void) {
  countSources = sources;
  const row = sidebarVisibility(() => client.addSidebarHeaderItem({ id: "catch-up", title: ownedTitle(MODE.name), Component: CatchUpRow(sources, screenId, open) }));
  row.set(true);
  // With one row (one-sidebar-row) Catch up is a button on Follow-up's row, not an item of its own.
  const off = subscribeDisplay(values => row.set(rowRegistered("catch-up", { values, dispatch: false, prs: false })));
  return () => { off(); row.dispose(); if (countSources === sources) countSources = null; };
}

// ---------------------------------------------------------------------------------------------------------------
// Settings → Chats & display → In the sidebar: one card, a live picture of the sidebar beside a switch per row.

type RowKey = "home" | "catchUp" | "dispatch" | "prs" | "oneRow";
type Field = (typeof SIDEBAR_CARD_ROWS)[number]["field"] | "enable_one_sidebar_row";
/** The card's words, one place (Settings search reads them from the switches, invariant 268). */
export const rowHints = (tr: Tr = english) => ({
  home: tr("app.sidebarRows.opensHomeNeedsYouFirstThenYour"),
  oneRow: tr("app.sidebarRows.oneRowHint"),
  catchUp: tr("app.sidebarRows.whatNeedsYouOneCardAtA"),
  dispatch: tr("app.sidebarRows.startWorkFromAnIssueAPR"),
  dispatchOff: tr("app.sidebarRows.isOffInSettings"),
  prs: tr("app.sidebarRows.yourPullRequestsInOnePlaceWith"),
  prsOff: tr("app.sidebarRows.isOffInSettingsFollowing"),
} as const);

/** One row of the picture: slides open and fades in when switched on, folds away when off. */
/** `marked`: a Follow-up row other than Follow-up's own, drawn with the sidebar's mark (invariant 429). */
function PreviewRow({ theme, on, icon, label, count, gear, marked, reduced, buttons }: { theme: Theme; on: boolean; icon: string | typeof FOLLOW_UP_ICON; label: string; count?: number; gear?: boolean; marked?: boolean; reduced: boolean; buttons?: { icon: RowIcon; count?: number }[] }) {
  const c = theme.colors;
  const v = useRef(new Animated.Value(on ? 1 : 0)).current;
  useEffect(() => { Animated.timing(v, { toValue: on ? 1 : 0, duration: reduced ? 0 : 220, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start(); }, [on, reduced]);
  const height = v.interpolate({ inputRange: [0, 1], outputRange: [0, 30] });
  const shift = v.interpolate({ inputRange: [0, 1], outputRange: [-10, 0] });
  return <Animated.View style={{ height, opacity: v, overflow: "hidden" }}>
    <Animated.View style={{ height: 30, flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 10, transform: [{ translateX: shift }] }}>
      {typeof icon === "string" ? <Icon name={icon} size={15} color={c.foreground} /> : <Icon icon={icon} size={15} color={c.foreground} />}
      <Text numberOfLines={1} style={{ flex: 1, color: c.foreground, fontSize: 13, fontWeight: "500" }}>{label}</Text>
      {!!count && <View style={{ minWidth: 16, height: 16, paddingHorizontal: 4, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: c.statusWarning }}><Text style={{ color: c.surface0, fontSize: 10, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{count}</Text></View>}
      {buttons?.map((b, i) => <View key={i} style={{ marginLeft: i ? 2 : 0 }}>
        <Glyph icon={b.icon} size={13} color={c.foregroundMuted} />
        {!!b.count && <View style={{ position: "absolute", top: -4, right: -6, minWidth: 12, height: 12, paddingHorizontal: 2, borderRadius: 6, alignItems: "center", justifyContent: "center", backgroundColor: c.statusWarning }}><Text style={{ color: c.surface0, fontSize: 8, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{b.count}</Text></View>}
      </View>)}
      {gear && <Icon name="Settings" size={12} color={c.foregroundMuted} />}
      {marked && <EndMark theme={theme as never} />}
    </Animated.View>
  </Animated.View>;
}

function PaseoRow({ theme, icon, label }: { theme: Theme; icon: string; label: string }) {
  const c = theme.colors;
  return <View style={{ height: 30, flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 10, opacity: 0.45 }}>
    <Icon name={icon} size={15} color={c.foregroundMuted} />
    <Text numberOfLines={1} style={{ flex: 1, color: c.foregroundMuted, fontSize: 13 }}>{label}</Text>
  </View>;
}

/** The picture: Paseo's rows dimmed, Follow-up's at full strength, a few workspace stubs under them. */
function SidebarPreview({ theme, on, needs, compact }: { theme: Theme; on: Record<RowKey, boolean>; needs: number; compact: boolean }) {
  const tr = useText();
  const c = theme.colors;
  const reduced = useReducedMotion();
  const counted = countRow(on);
  // One row (one-sidebar-row): the other rows fold away and come back as buttons on Follow-up's row.
  const one = on.oneRow;
  const buttons = one ? [...(on.catchUp ? [{ icon: ROW_ICONS.catchUp, count: needs }] : []), ...(on.dispatch ? [{ icon: ROW_ICONS.dispatch }] : []), ...(on.prs ? [{ icon: ROW_ICONS.prs }] : []), { icon: "Settings" }] : undefined;
  const stub = (w: number, i: number) => <View key={i} style={{ height: 8, width: `${w}%` as `${number}%`, borderRadius: 4, backgroundColor: c.surface2, marginHorizontal: 10, marginTop: 10 }} />;
  return <View accessibilityLabel={tr("app.sidebarRows.previewOfTheSidebar")} style={{ width: compact ? "100%" : 220, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface1, paddingVertical: 8, overflow: "hidden" }}>
    <PaseoRow theme={theme} icon="Plus" label={tr("app.sidebarRows.newWorkspace")} />
    <PreviewRow theme={theme} reduced={reduced} on={on.home && !one} icon={FOLLOW_UP_ICON} label={tr("app.sidebarRows.followUp")} count={counted === "home" ? needs : undefined} gear />
    <PreviewRow theme={theme} reduced={reduced} on={on.home && one} icon={FOLLOW_UP_ICON} label={tr("app.sidebarRows.followUp")} count={counted === "home" ? needs : undefined} buttons={buttons} />
    <PreviewRow theme={theme} reduced={reduced} on={on.catchUp && !one} icon={ROW_ICONS.catchUp} label={MODE.name} count={counted === "catchUp" ? needs : undefined} marked />
    <PreviewRow theme={theme} reduced={reduced} on={on.dispatch && !one} icon={ROW_ICONS.dispatch} label={NEW_NAME} marked />
    <PreviewRow theme={theme} reduced={reduced} on={on.prs && !one} icon={ROW_ICONS.prs} label={PRS_NAME} marked />
    <View style={{ height: 1, backgroundColor: c.border, marginHorizontal: 10, marginTop: 8 }} />
    {[62, 78, 50, 70].map(stub)}
    <View style={{ height: 6 }} />
  </View>;
}

/** The sidebar's own count: the same Home counts its row reads, so the picture never shows another number. */
function CountedPreview({ sources, ...rest }: { sources: HomeSources; theme: Theme; on: Record<RowKey, boolean>; compact: boolean }) {
  return <SidebarPreview {...rest} needs={useHomeCounts(sources).needs} />;
}

export function SidebarRowsCard({ theme, compact }: { theme: Theme; compact: boolean }) {
  const tr = useText();
  const settings = useSettings(displayPreferences);
  if (settings.status !== "ready") return null;
  const values = settings.values;
  const dispatchOn = featureOnNow("dispatch");
  const prsOn = featureOnNow("prs");
  const on: Record<RowKey, boolean> = { home: followUpRowOn(values), catchUp: catchUpRowOn(values), dispatch: dispatchOn && values.enable_new_sidebar_row !== false,
    prs: prsOn && (values as { enable_prs_sidebar_row?: boolean }).enable_prs_sidebar_row !== false, oneRow: oneRowOn(values) };
  const save = (field: Field, v: boolean) => void settings.save({ ...values, [field]: v }, settings.revision);
  const sources = countSources;
  return <SettingsCard>
    <View style={{ flexDirection: compact ? "column" : "row", gap: compact ? 4 : 20, padding: compact ? 12 : 16, paddingBottom: compact ? 0 : 16, alignItems: compact ? "stretch" : "flex-start" }}>
      {sources ? <CountedPreview sources={sources} theme={theme} on={on} compact={compact} /> : <SidebarPreview theme={theme} on={on} needs={0} compact={compact} />}
      <View style={{ flex: 1, minWidth: 0 }}>
        <SettingsSwitch label={tr("app.sidebarRows.oneRow")} hint={rowHints(tr).oneRow} value={on.oneRow} disabled={settings.saving || !on.home} onValueChange={v => save("enable_one_sidebar_row", v)} />
        <SettingsSwitch label={tr("app.sidebarRows.followUp")} hint={rowHints(tr).home} value={on.home} disabled={settings.saving} onValueChange={v => save("enable_follow_up_sidebar_row", v)} />
        <SettingsSwitch label={MODE.name} hint={rowHints(tr).catchUp} value={on.catchUp} disabled={settings.saving} onValueChange={v => save("enable_catch_up_sidebar_row", v)} />
        <SettingsSwitch label={NEW_NAME} hint={dispatchOn ? rowHints(tr).dispatch : rowHints(tr).dispatchOff} value={on.dispatch} disabled={settings.saving || !dispatchOn} onValueChange={v => save("enable_new_sidebar_row", v)} />
        <SettingsSwitch label={PRS_NAME} hint={prsOn ? rowHints(tr).prs : rowHints(tr).prsOff} value={on.prs} disabled={settings.saving || !prsOn} onValueChange={v => save("enable_prs_sidebar_row", v)} />
      </View>
    </View>
  </SettingsCard>;
}

/** Paseo's Settings → Sidebar with Follow-up picked (shared/sidebar-setup.ts), in the theme's own variant. */
function SidebarPicture({ theme, compact }: { theme: Theme; compact: boolean }) {
  const c = theme.colors; const img = SIDEBAR_SETUP_IMAGE;
  return <View style={{ borderRadius: 8, overflow: "hidden", borderWidth: 1, borderColor: c.border, backgroundColor: c.surface2, maxWidth: compact ? undefined : 460, width: "100%" }}>
    <Image accessibilityLabel={img.alt} source={{ uri: isLight(c) ? img.light : img.dark }} resizeMode="contain" style={{ width: "100%", aspectRatio: img.width / img.height }} />
  </View>;
}

/**
 * What Follow-up adds to Paseo's sidebar, one component for Settings → Chats & display → In the sidebar and setup's In
 * your sidebar page (setup-does-it-in-place, invariant 451): the rows card, where Paseo reorders them, and, on a Paseo
 * with sidebar views while Follow-up isn't the sidebar yet (invariant 289), how to make it the whole sidebar: one click
 * on Paseo 0.21+ (`client.sidebarView.select`, invariant 801; agents: use_sidebar_view), else the place and its picture.
 */
export function SidebarSetup({ theme, compact }: { theme: Theme; compact: boolean }) {
  const tr = useText();
  const c = theme.colors;
  const view = sidebarSetupShown({ offered: useSidebarViewOffered(), chosen: useSidebarViewActive() });
  const way = sidebarSetupWay(useSidebarViewSelectable());
  const [switching, setSwitching] = useState(false);
  const [failed, setFailed] = useState(false);
  // After the click the group goes (Follow-up is the sidebar); a phone's sidebar is a closed drawer, so say it happened.
  const [done, setDone] = useState(false);
  const meta = { color: c.foregroundMuted, fontSize: 12, lineHeight: 17 } as const;
  const place = <Text style={{ color: c.foreground }}>{SIDEBAR_SETUP_PLACE}</Text>;
  const use = async () => {
    setSwitching(true); setFailed(false);
    const ok = await selectSidebarView();
    setSwitching(false); setFailed(!ok); setDone(ok);
  };
  return <View style={{ gap: 10 }}>
    <SidebarRowsCard theme={theme} compact={compact} />
    <Text style={[meta, { paddingHorizontal: 4 }]}>{tr("app.sidebarRows.paseoOrder")}</Text>
    {!view && done && <View accessibilityLiveRegion="polite" style={{ flexDirection: "row", gap: 8, alignItems: "flex-start", marginTop: 6, paddingHorizontal: 4 }}>
      <Icon name="CircleCheck" size={15} color={c.statusSuccess} />
      <Text style={[meta, { flex: 1 }]}><Text style={{ color: c.foreground }}>{tr("app.sidebarRows.followUpIsYourSidebarNow")}</Text> {tr("app.sidebarRows.switchBackAnyTime")}</Text>
    </View>}
    {view && <View style={{ gap: 8, marginTop: 6, paddingHorizontal: 4 }}>
      <Text accessibilityRole="header" style={{ color: c.foreground, fontSize: 13, lineHeight: 18, fontWeight: "600" }}>{tr("app.sidebarRows.orMakeFollowUpTheWholeSidebar")}</Text>
      {way === "button" ? <>
        <Text style={meta}>{tr("app.sidebarRows.needsYouAndYourWorkspaces")} {tr("app.sidebarRows.switchBackAnyTime")}</Text>
        <View style={{ alignItems: compact ? "stretch" : "flex-start", marginTop: 2 }}>
          <Button theme={theme} compact={compact} kind="secondary" icon="PanelLeft" title={tr("app.sidebarRows.useFollowUpsView")} loading={switching} testID="sidebar-setup-use-view" onPress={() => { void use(); }} />
        </View>
        {failed && <Text accessibilityLiveRegion="polite" style={meta}>{tr("app.sidebarRows.paseoDidntSwitch")}{place}.</Text>}
      </> : <>
        <Text style={meta}>{tr("app.sidebarRows.needsYouAndYourWorkspacesInPlace")}{place}.</Text>
        <SidebarPicture theme={theme} compact={compact} />
      </>}
    </View>}
  </View>;
}
