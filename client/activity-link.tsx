import { Platform } from "react-native";
import { Pressable, Text } from "./text";
import type { Theme } from "./kit";

/**
 * The way into Follow-up activity from surfaces that aren't Home (the workspace panel's Activity card, Settings, the
 * Pull requests page, the Updates notice): set once by index.client.tsx, so those surfaces need no navigation prop.
 * `section` lands on one of the page's sections.
 */
let open: ((section?: string) => void) | null = null;
export function setOpenActivity(fn: (section?: string) => void): void { open = fn; }
export function openActivity(section?: string): void { open?.(section); }
export const canOpenActivity = () => !!open;

/**
 * A failure's way to its story on the Activity page ("Why →", "See GitHub use →", "History →", "Details →"): a quiet
 * underlined link at the end of the line that says what failed, drawn only when the page can open. 44 pt on touch.
 */
export function ActivityLink({ theme, touch = false, title, section, testID }: { theme: Theme; touch?: boolean; title: string; section: string; testID?: string }) {
  if (!canOpenActivity()) return null;
  const c = theme.colors;
  return <Pressable testID={testID} accessibilityRole="link" accessibilityLabel={`${title.replace(/ →$/, "")}: open Follow-up activity`} onPress={() => openActivity(section)} hitSlop={touch ? 0 : 6}
    style={{ alignSelf: "flex-start", minHeight: touch ? 44 : undefined, justifyContent: "center", ...(Platform.OS === "web" ? { cursor: "pointer" } as object : {}) }}>
    <Text style={{ color: c.foregroundMuted, fontSize: touch ? 13 : 12, lineHeight: touch ? 18 : 17, textDecorationLine: "underline" }}>{title}</Text>
  </Pressable>;
}
