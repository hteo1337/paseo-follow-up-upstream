import type { ReactNode } from "react";
import { View } from "react-native";
import type { PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { Icon, SidebarRow, type SidebarRowProps } from "@getpaseo/plugin/client/ui";
import { FOLLOW_UP_ICON } from "./follow-up-icon";

/**
 * Follow-up's mark on its sidebar rows (invariant 429). Catch up, Dispatch and Pull requests draw through
 * `OwnedSidebarRow`; Follow-up's own row draws the glyph as its icon and needs none.
 */
type Theme = PluginSidebarItemProps["theme"];

/** The mark: 12 px, muted and faint, last in the row, so the row's name and count stay first. */
export const END_MARK = { size: 12, opacity: 0.55 } as const;

export function EndMark({ theme }: { theme: Theme }) {
  return <View testID="follow-up-row-mark" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ opacity: END_MARK.opacity }}>
    <Icon icon={FOLLOW_UP_ICON} size={END_MARK.size} color={theme.colors.foregroundMuted} />
  </View>;
}

/** The row's trailing slot with the mark last, after any count or key: pure, so the test reads it without a host. */
export function markedTrailing(trailing: ReactNode, theme: Theme): ReactNode {
  return <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>{trailing ?? null}<EndMark theme={theme} /></View>;
}

/** A Follow-up row in Paseo's sidebar, with Follow-up's mark (invariant 429). */
export function OwnedSidebarRow({ theme, trailing, ...rest }: SidebarRowProps & { theme: Theme }) {
  return <SidebarRow {...rest} trailing={markedTrailing(trailing, theme)} />;
}
