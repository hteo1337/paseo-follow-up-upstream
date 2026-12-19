import { createContext, forwardRef, useContext, type ElementRef } from "react";
import { Platform, Pressable as RNPressable, Text as RNText, type PressableProps, type TextProps } from "react-native";
import { CONTROL_ROLES, selectableFor } from "./text-rules";
import { scaleTextStyle, useTypeScale } from "./type-scale";

/**
 * Follow-up's Text and Pressable. Every surface imports these, never react-native's (tests/selectable-text.test.ts).
 * Text is selectable on web and desktop, so a person can copy what Follow-up shows; inside a control-role Pressable
 * (button, link, tab, radio…) it is the control's label and isn't. An explicit `selectable` wins. Its written
 * `fontSize` and `lineHeight` follow Paseo's Interface size (client/type-scale.tsx, invariant 479).
 */
const InControl = createContext(false);

/** Content inside a control that a person may still copy, such as an option card's description: selectable on web. */
export const copyable: true | undefined = Platform.OS === "web" ? true : undefined;

export const Text = forwardRef<ElementRef<typeof RNText>, TextProps>(function Text(props, ref) {
  const inControl = useContext(InControl);
  const ratio = useTypeScale();
  return <RNText ref={ref} {...props} style={scaleTextStyle(props.style, ratio)} selectable={selectableFor(props.selectable, inControl, Platform.OS)} />;
});

export const Pressable = forwardRef<ElementRef<typeof RNPressable>, PressableProps>(function Pressable(props, ref) {
  const role = (props.accessibilityRole ?? (props as { role?: string }).role) as string | undefined;
  const inner = <RNPressable ref={ref} {...props} />;
  return role && CONTROL_ROLES.has(role) ? <InControl.Provider value>{inner}</InControl.Provider> : inner;
});
