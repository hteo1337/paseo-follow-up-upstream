// The draft mark (invariant 485, `a-draft-reads-at-a-glance`): GitHub's draft pull request glyph and a muted "Draft",
// in the surface's muted ink, no new colour. Every PR row, header, preview and chip draws this one component.
import { View } from "react-native";
import { Icon } from "@getpaseo/plugin/client/ui";
import { Text } from "./text";
import { useText } from "./i18n";

export function DraftMark({ muted, size = 12, fontSize = 12, lineHeight }: { muted: string; size?: number; fontSize?: number; lineHeight?: number }) {
  const t = useText();
  return <View testID="follow-up-draft-mark" style={{ flexDirection: "row", alignItems: "center", gap: 3, flexShrink: 0 }}>
    <Icon name="GitPullRequestDraft" size={size} color={muted} />
    <Text numberOfLines={1} style={{ color: muted, fontSize, ...(lineHeight ? { lineHeight } : {}) }}>{t("prs.draftMark")}</Text>
  </View>;
}
