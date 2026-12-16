import { View } from "react-native";
import { AfterDelay, Skeleton, skeletonColor } from "./motion";
import type { Colors } from "./theme";

/**
 * A stats page still being read (Activity, Usage; invariant 819): a section heading, a row of figure tiles, a chart
 * band and a few rows, the shapes its Body draws, so the page fills in where they stood. Held back by AfterDelay.
 */
export function StatsSkeleton({ c, compact, label, tiles = 3, rows = 4 }: { c: Colors; compact: boolean; label: string; tiles?: number; rows?: number }) {
  const bar = skeletonColor(c);
  return <AfterDelay><View accessible accessibilityLabel={label} style={{ gap: compact ? 18 : 22 }}>
    <View style={{ gap: 10 }}>
      <Skeleton width={120} height={13} color={bar} />
      <View style={{ flexDirection: compact ? "column" : "row", gap: 12 }}>
        {Array.from({ length: tiles }, (_, i) => <View key={i} style={{ flex: compact ? undefined : 1, gap: 8, padding: 14, borderRadius: 10, borderWidth: 1, borderColor: c.border }}>
          <Skeleton width="48%" height={9} color={bar} />
          <Skeleton width={(["36%", "44%", "30%"] as const)[i % 3]} height={20} color={bar} />
        </View>)}
      </View>
    </View>
    <Skeleton width="100%" height={compact ? 96 : 120} radius={10} color={bar} />
    <View>
      {Array.from({ length: rows }, (_, i) => <View key={i} style={{ height: compact ? 48 : 36, flexDirection: "row", alignItems: "center", gap: 12, borderTopWidth: i ? 1 : 0, borderTopColor: c.border }}>
        <View style={{ flex: 1 }}><Skeleton width={(["52%", "64%", "40%", "58%"] as const)[i % 4]} height={10} color={bar} /></View>
        <Skeleton width={48} height={10} color={bar} />
      </View>)}
    </View>
  </View></AfterDelay>;
}
