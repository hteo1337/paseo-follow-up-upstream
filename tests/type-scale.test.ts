// text-follows-paseo-sizes (invariant 479): Follow-up's written sizes follow Paseo's Settings > Appearance >
// Interface size through one type scale (client/type-scale.tsx). Paseo 0.21 hands every surface `theme.fontSize`;
// older hosts hand none and Follow-up draws exactly as written. Both paths run the real Text, Field and the
// registration wrapper under the native stand-in.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createElement as ce, type ComponentType } from "react";
const createElement = (type: unknown, props: unknown, ...kids: unknown[]) => ce(type as never, props as never, ...(kids as never[]));

register("./support/native/hooks.mjs", import.meta.url);
type Node = { type: unknown; props: Record<string, any>; children: unknown[] };
type Rendered = { root: { findAll(f: (n: Node) => boolean): Node[] }; unmount(): void };
const { create, act } = await import("react-test-renderer" as string) as { create: (el: unknown) => Rendered; act: (f: () => Promise<void> | void) => Promise<void> };
const { Text } = await import("../client/text");
const { Field } = await import("../client/field");
const scale = await import("../client/type-scale");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ROOT = join(import.meta.dirname, "..");

const colors = new Proxy({}, { get: () => "#888888" });
/** Paseo 0.21's theme at an Interface size: its ramp scaled by `base / 14` and rounded (Paseo appearance/apply.ts). */
const paseoTheme = (base: number) => {
  const r = base / 14, round = (n: number) => Math.round(n * r);
  return { colors, fontSize: { sm: round(12), base: round(14), lg: round(16), xl: round(18), "2xl": round(20), "3xl": round(22), "4xl": round(26), content: 15, code: 12 } };
};
const OLD_HOST: { colors: object; fontSize?: undefined } = { colors };

const written = { fontSize: 12, lineHeight: 17, color: "red" };

/** Registers `Surface` through the wrapped client, as index.client.tsx does, and draws it with `theme`. */
async function drawRegistered(theme: unknown) {
  const added: { Component: ComponentType<{ theme: unknown }> }[] = [];
  const host = { addScreen(c: { Component: ComponentType<{ theme: unknown }> }) { added.push(c); return () => {}; } };
  const Surface = () => createElement(Text, { style: written }, "Ready to merge");
  scale.withTypeScale(host as never).addScreen({ id: "s", title: "S", Component: Surface } as never);
  let r!: Rendered;
  await act(() => { r = create(createElement(added[0]!.Component, { theme })); });
  const style = r.root.findAll(n => n.type === "Text")[0]!.props.style;
  await act(() => r.unmount());
  return style as Record<string, unknown>;
}

test("an older host (no theme.fontSize) and Paseo's default size draw every written style untouched", async () => {
  assert.equal(scale.typeScaleOf(OLD_HOST), 1);
  assert.equal(scale.typeScaleOf(undefined), 1);
  // Each platform's own default: 14 on web and desktop, 15 in the phone app (the stand-in is Android).
  assert.equal(scale.typeScaleOf(paseoTheme(14), "web"), 1);
  assert.equal(scale.typeScaleOf(paseoTheme(15), "ios"), 1);
  assert.equal(scale.typeScaleOf(paseoTheme(15), "android"), 1);
  assert.equal(scale.typeScaleOf(paseoTheme(15), "web"), 15 / 14, "15 on web is a larger size");
  assert.equal(scale.typeScaleOf({ fontSize: { base: Number.NaN } }), 1, "an odd value is the default, never a broken size");
  // The very same style object reaches React Native: no visual change and no extra work at the default.
  assert.equal(scale.scaleTextStyle(written, 1), written);
  assert.equal(await drawRegistered(OLD_HOST), written);
  assert.equal(await drawRegistered(paseoTheme(15)), written, "the phone app at its default");
});

test("at a larger Interface size every written size scales as Paseo's ramp does, line height with it", async () => {
  for (const base of [12, 16, 18, 20]) {
    // On web a 12 here is Paseo's sm and a 14 its base, so Follow-up's text matches Paseo's own at every size.
    const theme = paseoTheme(base), web = scale.typeScaleOf(theme, "web");
    assert.equal(scale.scaleSize(12, web), theme.fontSize.sm, `12 at base ${base}`);
    assert.equal(scale.scaleSize(14, web), theme.fontSize.base);
    assert.equal(scale.scaleSize(18, web), theme.fontSize.xl);
    // The phone app (the stand-in) scales from its own default, 15.
    const style = await drawRegistered(theme);
    assert.equal(style.fontSize, Math.round(12 * base / 15));
    assert.equal(style.lineHeight, Math.round(17 * base / 15), "the line grows with its text, so nothing clips");
    assert.equal(style.color, "red", "everything else is the written style");
  }
});

test("the size reaches nested and portalled text, and a field's text and placeholder fit", async () => {
  const theme = paseoTheme(18);
  let r!: Rendered;
  await act(() => {
    r = create(createElement(scale.TypeScaleRoot, { theme },
      createElement(Text, { style: [{ fontSize: 13 }, { fontWeight: "600" }] }, "Outer ", createElement(Text, { style: { fontSize: 11 } }, "inner")),
      createElement(Field, { style: { fontSize: 13, lineHeight: 18 }, value: "", placeholder: "Search" })));
  });
  const texts = r.root.findAll(n => n.type === "Text").map(n => n.props.style);
  assert.deepEqual(texts.map(s => s.fontSize), [16, 13]); // 13 and 11 at 18/15
  assert.equal(texts[0].fontWeight, "600", "a style array is flattened, not dropped");
  const input = r.root.findAll(n => n.type === "TextInput")[0]!.props.style;
  assert.equal(input.fontSize, 16); assert.equal(input.lineHeight, 22);
  await act(() => r.unmount());
});

test("the wrapper leaves an older host's missing APIs missing and passes every other call through", () => {
  const calls: unknown[] = [];
  const host = { addCommandCenterItem(c: unknown) { calls.push(c); return () => {}; }, rpc: () => "rpc", paseo: { x: 1 } };
  const client = scale.withTypeScale(host as never) as unknown as Record<string, unknown> & typeof host;
  assert.equal(client.addSidebarView, undefined, "a guard like `typeof client.addSidebarView === 'function'` still sees an old host");
  assert.equal("addSidebarView" in client, false);
  assert.equal(client.rpc(), "rpc"); assert.equal(client.paseo, host.paseo);
  const item = { id: "x", onSelect() {} };
  client.addCommandCenterItem(item);
  assert.equal(calls[0], item, "a contribution without a Component is passed as it is");
});

test("every registration goes through the scaled client", async () => {
  // contribute() wraps the host once; nothing registers a Component on the raw host it was given.
  const entry = await readFile(join(ROOT, "index.client.tsx"), "utf8");
  assert.match(entry, /const scaled = withTypeScale\(host\);/);
  assert.match(entry, /withButtonVisibility\(scaled\)/);
  assert.deepEqual(entry.match(/\bhost\.add[A-Z]\w*\(/g) ?? [], [], "no add* call on the raw host");
  // The raw host goes only to the wrapper and to the inbox store, which registers nothing.
  assert.deepEqual([...entry.matchAll(/(\w+)\(host[,)]/g)].map(m => m[1]).sort(), ["createInboxStore", "withTypeScale"]);
});

test("a row's width estimates follow the scale, and are unchanged at the default", async () => {
  const h = await import("../shared/home.ts");
  const r = { title: "Billing retries", word: "Decision", line: "Fail with card_declined retry", mark: "2 running", rail: true, sendNow: false, read: true, holds: 12 };
  // At 1 every estimate is exactly the old one (an omitted ratio).
  assert.equal(h.lineBasis(r.line, 1), h.lineBasis(r.line));
  assert.equal(h.lineWidth(r.line, 1), h.lineWidth(r.line));
  assert.equal(h.lineFloor(r.line, 1), h.lineFloor(r.line));
  assert.equal(h.titleFloor(r.title, 1), h.titleFloor(r.title));
  assert.equal(h.rowReserve(r, 1), h.rowReserve(r));
  assert.equal(h.titleRoom(r, 1), h.titleRoom(r));
  assert.equal(h.titleMaxCss(r.title, 300, 1), h.titleMaxCss(r.title, 300));
  assert.equal(h.lineFloorCss(r.line, 300, 1), h.lineFloorCss(r.line, 300));
  assert.equal(h.lineWidth(r.line), Math.ceil((r.line.length + 1) * 5.6));
  // Larger text needs proportionally more room: a line is never cut beside blank space it could have used.
  const k = 18 / 14;
  assert.equal(h.lineWidth(r.line, k), Math.ceil((r.line.length + 1) * 5.6 * k));
  assert.ok(h.lineBasis(r.line, k) > h.lineBasis(r.line));
  assert.equal(h.lineFloor("x".repeat(200), k), Math.round(160 * k));
  assert.ok(h.rowReserve(r, k) > h.rowReserve(r));
  assert.ok(h.titleRoom(r, k) > h.titleRoom(r));
});
