// Follow-up's type scale (`text-follows-paseo-sizes`, invariant 479). Follow-up writes its sizes as plain numbers,
// tuned against Paseo's own text at its default size. Paseo 0.21 hands every surface `theme.fontSize`, scaled by
// Settings > Appearance > Interface size; Follow-up scales each number by how far that size is from the platform's
// default (`fontSize.base` over 14 on web and desktop, 15 in the phone app, Paseo's `initialUiBaseFontSize`) and
// rounds as Paseo rounds its ramp. On web a 12 here is Paseo's `sm` at every size.
// At the default size, and on hosts older than 0.21 (no `theme.fontSize`), the ratio is exactly 1 and every number
// draws as written: no visual change, and no extra work (`Text` and `Field` pass their style through untouched).
//
// The ratio reaches the drawing through one place: every contribution's Component is wrapped at registration
// (`withTypeScale`, index.client.tsx), which provides the ratio from that surface's own `theme`. Follow-up's `Text`
// (client/text.tsx) and `Field` (client/field.tsx) read it, so the ~600 written sizes need no edits.
import { createContext, createElement, useContext, type ComponentType, type ReactNode } from "react";
import { Platform, StyleSheet, type StyleProp, type TextStyle } from "react-native";
import type { PluginClientContext } from "@getpaseo/plugin/client";

/**
 * Paseo's `theme.fontSize.base` at the default Interface size: 14 on web and desktop, 15 in the phone app
 * (`initialUiBaseFontSize`, Paseo constants/presentation.ts), so a phone at its default draws as written too.
 */
export const paseoDefaultBase = (platform: string = Platform.OS): number => (platform === "ios" || platform === "android" ? 15 : 14);

type FontSizes = { base?: unknown } | undefined | null;

/** Interface size ÷ the platform's default: 1 at the default size, on hosts that send no `fontSize`, and on any odd value. */
export function typeScaleOf(theme: { fontSize?: FontSizes } | undefined | null, platform?: string): number {
  const base = theme?.fontSize?.base;
  return typeof base === "number" && Number.isFinite(base) && base > 0 ? base / paseoDefaultBase(platform) : 1;
}

/** One written size at this ratio: unchanged at 1, else rounded to a whole pixel as Paseo rounds its ramp. */
export function scaleSize(size: number, ratio: number): number {
  return ratio === 1 ? size : Math.max(1, Math.round(size * ratio));
}

/**
 * A text style at this ratio: `fontSize` and a numeric `lineHeight` scale together, so a line never clips its text.
 * The same object back at 1 (and when the style sets neither), so the default draw is the written style itself.
 */
export function scaleTextStyle<S extends StyleProp<TextStyle>>(style: S, ratio: number): S {
  if (ratio === 1 || !style) return style;
  const flat = StyleSheet.flatten(style) as TextStyle | undefined;
  if (!flat) return style;
  const size = typeof flat.fontSize === "number", line = typeof flat.lineHeight === "number";
  if (!size && !line) return style;
  return { ...flat, ...(size ? { fontSize: scaleSize(flat.fontSize!, ratio) } : {}), ...(line ? { lineHeight: scaleSize(flat.lineHeight!, ratio) } : {}) } as S;
}

const Ratio = createContext<number | null>(null);
/** The last ratio a surface drew with: text outside any wrapped surface (none today) still follows the setting. */
let lastRatio = 1;

/** The ratio for the text being drawn: the nearest surface's, else the last one any surface drew with. */
export function useTypeScale(): number {
  return useContext(Ratio) ?? lastRatio;
}

/** One written size at the surface's ratio, for sizes that aren't a Text or Field style (a DOM node, an SVG label). */
export function useScaledSize(size: number): number {
  return scaleSize(size, useTypeScale());
}

/** Provides one surface's ratio from its own theme. */
export function TypeScaleRoot({ theme, children }: { theme: { fontSize?: FontSizes } | undefined; children?: ReactNode }) {
  const ratio = typeScaleOf(theme);
  lastRatio = ratio;
  return createElement(Ratio.Provider, { value: ratio }, children);
}

const wrapped = new WeakMap<ComponentType<never>, ComponentType<never>>();
/** A contribution Component that provides its surface's ratio around itself; the same wrapper for the same Component. */
export function scaledComponent<P>(Component: ComponentType<P>): ComponentType<P> {
  const known = wrapped.get(Component as ComponentType<never>);
  if (known) return known as ComponentType<P>;
  const Scaled = (props: P) => createElement(TypeScaleRoot, { theme: (props as { theme?: { fontSize?: FontSizes } } | null)?.theme },
    createElement(Component as ComponentType<object>, props as object));
  Scaled.displayName = `TypeScale(${Component.displayName ?? Component.name ?? "Component"})`;
  wrapped.set(Component as ComponentType<never>, Scaled as ComponentType<never>);
  return Scaled;
}

/**
 * The client every Follow-up registration goes through: each `add*` call whose contribution carries a `Component`
 * registers it wrapped in its surface's ratio (`scaledComponent`). Everything else passes through to the host as it
 * is, including what an older host lacks (a missing `add*` stays missing, so the callers' guards still see it).
 */
export function withTypeScale(client: PluginClientContext): PluginClientContext {
  return new Proxy(client, {
    get(target, key, receiver) {
      const value = Reflect.get(target, key, receiver) as unknown;
      if (typeof key !== "string" || !key.startsWith("add") || typeof value !== "function") return value;
      return (contribution: unknown, ...rest: unknown[]) => {
        const item = contribution as { Component?: unknown } | null;
        const next = item && typeof item === "object" && typeof item.Component === "function"
          ? { ...item, Component: scaledComponent(item.Component as ComponentType<unknown>) } : contribution;
        return (value as (...a: unknown[]) => unknown).call(target, next, ...rest);
      };
    },
  });
}
