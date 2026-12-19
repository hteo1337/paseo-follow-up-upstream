// overlay-takes-clicks-where-it-draws (invariant 899): on the web every React Native view is its own stacking
// context (position relative, z-index 0), so something drawn past its section's edge (a floating button, a list)
// paints over the sections after it but the later section still wins the click there. A section that holds such an
// overlay is a Raisable: the overlay calls RaiseSlot with true while it's out, and the section rises over the ones
// after it, and so does every Raisable around it, up to the panel's own column slot.
import { useContext, useEffect, useState, type ReactNode, type Ref } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { RaiseSlot } from "./float-over";

/** How high a raised section sits: over its later siblings (z-index 0), under app-wide layers. */
export const RAISED_Z = 30;

export function Raisable({ children, style, viewRef }: { children: ReactNode; style?: StyleProp<ViewStyle>; viewRef?: Ref<View> }) {
  const [up, setUp] = useState(false);
  const parent = useContext(RaiseSlot);
  useEffect(() => { parent?.(up); }, [parent, up]);
  useEffect(() => () => parent?.(false), [parent]);
  return <View ref={viewRef} collapsable={false} style={[style, up ? { zIndex: RAISED_Z } : null]}><RaiseSlot.Provider value={setUp}>{children}</RaiseSlot.Provider></View>;
}

/** An overlay that draws past its section: raises the nearest Raisable while `out`. */
export function useRaiseWhile(out: boolean) {
  const raise = useContext(RaiseSlot);
  useEffect(() => { raise?.(out); }, [raise, out]);
  useEffect(() => () => raise?.(false), [raise]);
}
