import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Dimensions, Platform, View } from "react-native";
import { Text } from "./text";
import { DEFAULT_LABEL_PALETTE, drawLabel, labelPlace, type LabelDoc, type LabelEl, type LabelPalette, type LabelRect } from "../shared/hover-title";
import { notice } from "./toast-store";

/**
 * Where an icon's long-press label shows (hoverTitle, invariant 1009). Never through the toast list: a label would take
 * an Undo's place at the limit, or be dropped behind three errors. Web: one element on the body, above every layer
 * (drawLabel). Native: the most recently mounted LabelHost draws it, and every Layer mounts one inside its Modal, so a
 * label in a dialog or the image viewer shows above it; with no host at all the host toast says it (notice). Either way
 * it stands against the control it names (`labelPlace`: under it, or above it with no room), never at the screen's foot.
 */
const SHOW_MS = 2500;
const hosts: number[] = [];
let nextHost = 1;
let current: { text: string; at: number; control: LabelRect | null } | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();
const emit = () => { for (const l of listeners) l(); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

let palette: LabelPalette = DEFAULT_LABEL_PALETTE;
/** The leading ToastHost hands over its theme's colours (labelPalette), so the label is the theme's inverse. */
export function setLabelPalette(next: LabelPalette): void { palette = next; }

/** `control`: the pressed control's box in window coordinates, so the label stands against it. */
export function showLabel(text: string, control: LabelRect | null = null): void {
  const doc = Platform.OS === "web" ? (globalThis as { document?: LabelDoc }).document : undefined;
  if (timer) clearTimeout(timer);
  if (doc) {
    const el: LabelEl | null = drawLabel(doc, text, palette, control);
    if (el) { timer = setTimeout(() => { el.style.opacity = "0"; }, SHOW_MS); return; }
  }
  if (!hosts.length) { notice(text); return; }
  current = { text, at: Date.now(), control };
  emit();
  timer = setTimeout(() => { current = null; emit(); }, SHOW_MS);
}

/** The label now and the host that draws it (tests). */
export const labelNow = () => ({ text: current?.text ?? null, control: current?.control ?? null, host: hosts.at(-1) ?? null });

type Measurable = { measureInWindow?(cb: (x: number, y: number, w: number, h: number) => void): void };

/** Draws the long-press label on native when it is the topmost host. Mounted in Layer and beside every ToastHost. */
export function LabelHost() {
  const [id] = useState(() => nextHost++);
  useEffect(() => { hosts.push(id); emit(); return () => { hosts.splice(hosts.indexOf(id), 1); emit(); }; }, [id]);
  const shown = useSyncExternalStore(subscribe, () => hosts.at(-1) === id ? current : null, () => null);
  const frame = useRef<View>(null);
  const [spot, setSpot] = useState<{ key: number; left: number; top: number } | null>(null);
  if (Platform.OS === "web" || !shown) return null;
  const at = spot?.key === shown.at ? spot : null;
  const setAt = (p: { left: number; top: number }) => setSpot({ key: shown.at, ...p });
  // Laid out unseen first; its size and the host's place in the window put it against the control.
  const place = (w: number, h: number) => {
    const win = Dimensions.get("window");
    const control = shown.control;
    if (!control) { setAt({ left: (win.width - w) / 2, top: win.height - h - 32 }); return; }
    const spot = labelPlace(control, { width: w, height: h }, win);
    const origin = frame.current as unknown as Measurable | null;
    if (origin?.measureInWindow) origin.measureInWindow((x, y) => setAt({ left: spot.left - x, top: spot.top - y }));
    else setAt({ left: spot.left, top: spot.top });
  };
  return <View ref={frame} pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, zIndex: 1000 }}>
    <View accessibilityLiveRegion="polite" onLayout={e => { if (!at) place(e.nativeEvent.layout.width, e.nativeEvent.layout.height); }}
      style={{ position: "absolute", left: at?.left ?? 0, top: at?.top ?? 0, opacity: at ? 1 : 0, maxWidth: Math.min(320, Dimensions.get("window").width - 16),
        paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, backgroundColor: palette.fill, borderWidth: 1, borderColor: palette.border,
        shadowColor: "#000", shadowOpacity: 0.35, shadowRadius: 20, shadowOffset: { width: 0, height: 6 }, elevation: 8 }}>
      <Text style={{ color: palette.text, fontSize: 13, fontWeight: "500", textAlign: "center" }}>{shown.text}</Text>
    </View>
  </View>;
}
