import { Platform } from "react-native";

/**
 * A scroll view's room for its scrollbar, always kept (a-scrollbar-never-flips-a-layout, invariant 834). Where
 * scrollbars take space (Windows, Linux, macOS with a mouse or "always show scrollbars"), a bar that comes and goes
 * narrows and widens everything inside; a layout that picks its shape by width (a card's image grid, the overview's
 * columns) then flips the content's height, the bar flips back, and the view flickers several times a second. With
 * the gutter reserved the width inside never depends on whether the content overflows. Overlay scrollbars (phones,
 * macOS by default) take no space, so this changes nothing there. Every vertical ScrollView in client/ carries it
 * (tests/scroll-gutter.test.ts); ./keyboard's ScrollView adds it itself.
 */
export const STABLE_GUTTER: object | null = Platform.OS === "web" ? { scrollbarGutter: "stable" } : null;
