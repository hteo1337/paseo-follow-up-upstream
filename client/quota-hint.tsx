import { Text } from "./text";
import { useText } from "./i18n";
import { useOpenLink } from "./open-link";
import { SMART_SESSION_README } from "../shared/quota-stop";
import type { Colors } from "./theme";

/**
 * The quiet line under a provider-quota row (invariant 494) while Smart Session's Session Guard isn't protecting that
 * agent: its Pause at the limit would pause before the window runs out and continue after the reset. Installed, the line
 * names where the setting is (Paseo lets a plugin open only its own settings screens); not installed, it links the
 * plugin's page. Session Guard on: no line (the row's hint is "none" and nothing draws).
 */
export function QuotaHintLine({ hint, c, size = 12, lines = 2 }: { hint: "settings" | "readme"; c: Colors; size?: number; lines?: number }) {
  const tr = useText();
  const open = useOpenLink();
  return <Text testID="follow-up-quota-hint" numberOfLines={lines} style={{ minWidth: 0, color: c.foregroundMuted, fontSize: size, lineHeight: Math.round(size * 1.4) }}>
    {tr("home.quota.hint")}{" "}
    {hint === "readme"
      ? <Text accessibilityRole="link" onPress={() => open(SMART_SESSION_README)} style={{ color: c.foregroundMuted, fontSize: size, textDecorationLine: "underline" }}>{tr("home.quota.hintReadme")}</Text>
      : <Text style={{ color: c.foregroundMuted, fontSize: size, fontWeight: "500" }}>{tr("home.quota.hintSettings")}</Text>}
  </Text>;
}
