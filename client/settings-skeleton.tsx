import { View } from "react-native";
import { SettingsCard } from "@getpaseo/plugin/client/ui";
import { AfterDelay, Skeleton, skeletonColor } from "./motion";
import type { Colors } from "./theme";

/**
 * A settings card still being read (invariant 819, `loading-is-never-static-text`): the card itself with `rows` rows
 * shaped like a setting (a label, a hint line and the control on the right), each as tall as Paseo's setting row, so
 * the real card replaces it without anything moving. Held back by AfterDelay, so a fast read never flashes it.
 */
export function SettingsSkeleton({ rows = 2, c, label, control = "switch" }: { rows?: number; c: Colors; label: string; control?: "switch" | "select" | "none" }) {
  const bar = skeletonColor(c);
  return <AfterDelay><SettingsCard>
    <View accessible accessibilityLabel={label}>
      {Array.from({ length: rows }, (_, i) => <View key={i} style={{ minHeight: 72, flexDirection: "row", alignItems: "center", gap: 16, paddingHorizontal: 16, paddingVertical: 14, borderTopWidth: i ? 1 : 0, borderTopColor: c.border }}>
        <View style={{ flex: 1, gap: 8 }}>
          <Skeleton width={(["38%", "46%", "32%"] as const)[i % 3]} height={11} color={bar} />
          <Skeleton width={(["72%", "64%", "58%"] as const)[i % 3]} height={9} color={bar} />
        </View>
        {control === "switch" ? <Skeleton width={36} height={20} radius={10} color={bar} /> : control === "select" ? <Skeleton width={120} height={32} radius={8} color={bar} /> : null}
      </View>)}
    </View>
  </SettingsCard></AfterDelay>;
}
