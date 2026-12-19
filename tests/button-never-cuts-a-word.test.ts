/**
 * a-button-never-cuts-a-word (invariant 457, with a-split-pane-fits-its-column): a kit Button draws the largest whole form that fits the room it gets: its
 * label with its key hint, its label, its short label ("Catch up · 2"), then its icon alone (the name stays its
 * accessible label and, on web, its hover title). A label is cut to an ellipsis only on a button with no icon and no
 * short label. A caption beside a title (Home's version) is drawn whole or not at all (WholeOrNone). 2026-12-14 (#783's
 * renders): at the side panel's 860 the fix for invariant 457 read "Disp…", "Ope…", "Home v…" and "Catch up on 2 that
 * nee…". The layout itself is checked in the harness (`scripts/screenshots.mjs --only pane-width`, which fails on a
 * cut label in either column).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { act, create, theme } from "./support/render";

const { Button, WholeOrNone, buttonFit } = await import("../client/kit");
const flat = (s: unknown): Record<string, unknown> => Array.isArray(s) ? Object.assign({}, ...s.flat(Infinity).filter(Boolean).map(flat)) : (s && typeof s === "object" ? s as Record<string, unknown> : {});
const layout = (width: number, height = 32) => ({ nativeEvent: { layout: { x: 0, y: 0, width, height } } });

test("buttonFit picks the largest whole form that fits, and never cuts a word while a smaller form fits", () => {
  const widths = { full: 220, title: 190, short: 120 };
  const all = { icon: true, short: true };
  assert.equal(buttonFit(null, widths, all), "full", "before layout, the whole button");
  assert.equal(buttonFit(260, widths, all), "full");
  assert.equal(buttonFit(220, widths, all), "full", "exactly its width fits");
  assert.equal(buttonFit(200, widths, all), "title", "the key hint goes first");
  assert.equal(buttonFit(150, widths, all), "short");
  assert.equal(buttonFit(60, widths, all), "icon", "below its short label it is its icon");
  assert.equal(buttonFit(150, widths, { icon: true, short: false }), "icon", "no short label: straight to its icon");
  assert.equal(buttonFit(60, widths, { icon: false, short: true }), "short", "no icon: the short label, cut as the last resort");
  assert.equal(buttonFit(60, { full: 220 }, { icon: false, short: false }), "title", "no icon, no short label: the ellipsis safety net");
});

// The forms are measured on web only (phones draw the whole label); the stand-in plays web for these renders.
const { Platform } = await import("react-native" as string) as { Platform: { OS: string } };
async function button(props: Record<string, unknown>) {
  let r: ReturnType<typeof create> | undefined;
  Platform.OS = "web";
  const el = createElement(Button, { theme, title: "Catch up on 2 that need you", shortTitle: "Catch up · 2", icon: "Layers", kind: "primary", onPress: () => {}, ...props } as never);
  try { await act(async () => { r = create(el); }); } finally { Platform.OS = "android"; }
  return r!;
}
const forms = (r: ReturnType<typeof create>) => r.root.findAll(n => typeof n.type !== "string" && typeof n.props.onLayout === "function" && n.props.testID !== "kit-button-slot");
const press = (r: ReturnType<typeof create>) => r.root.findAll(n => n.props.accessibilityRole === "button" && typeof n.type !== "string")[0]!;
const drawn = (r: ReturnType<typeof create>) => press(r).findAll(n => typeof n.type !== "string" && n.props.numberOfLines === 1 && typeof n.props.children === "string").map(n => n.props.children).filter((t, i, a) => a.indexOf(t) === i);
async function laidOut(r: ReturnType<typeof create>, widths: number[], room: number) {
  await act(() => { forms(r).forEach((f, i) => (f.props.onLayout as (e: unknown) => void)(layout(widths[i]!))); });
  const slot = r.root.findAll(n => n.props.testID === "kit-button-slot" && typeof n.type !== "string")[0]!;
  await act(() => { (slot.props.onLayout as (e: unknown) => void)(layout(room)); });
}

test("a Button with an icon goes short, then icon-only, instead of cutting its label; its name stays", async () => {
  // Forms in order: whole (with no key hint here), short.
  for (const [room, want] of [[300, ["Catch up on 2 that need you"]], [150, ["Catch up · 2"]], [40, []]] as const) {
    const r = await button({});
    assert.equal(forms(r).length, 2, "the whole and the short form are laid out off screen");
    await laidOut(r, [220, 110], room);
    assert.deepEqual(drawn(r), want, `room ${room}`);
    assert.equal(press(r).props.accessibilityLabel, "Catch up on 2 that need you", "the accessible name is always the whole label");
  }
});

test("the slot keeps the whole label's width whatever form it draws, so the choice can't feed back into the room", async () => {
  const r = await button({});
  await laidOut(r, [220, 110], 40);
  const slot = r.root.findAll(n => n.props.testID === "kit-button-slot" && typeof n.type !== "string")[0]!;
  assert.equal(flat(slot.props.style).width, 221, "its measured width plus the pixel onLayout rounds away");
  assert.equal(flat(slot.props.style).flexShrink, 1);
});

test("a Button with no icon and no short label keeps the ellipsis as its last resort", async () => {
  const r = await button({ icon: undefined, shortTitle: undefined, title: "Read & next" });
  await laidOut(r, [120], 60);
  assert.deepEqual(drawn(r), ["Read & next"]);
});

test("WholeOrNone draws its content whole or hides it, never cut", async () => {
  let r: ReturnType<typeof create> | undefined;
  await act(async () => { r = create(createElement(WholeOrNone, { grow: 1, children: createElement("version-mark") } as never)); });
  const outer = r!.root.findAll(n => n.props.testID === "kit-whole-or-none" && typeof n.type !== "string")[0]!;
  const inner = r!.root.findAll(n => typeof n.type !== "string" && typeof n.props.onLayout === "function" && n !== outer)[0]!;
  await act(() => { (inner.props.onLayout as (e: unknown) => void)(layout(80, 20)); (outer.props.onLayout as (e: unknown) => void)(layout(40, 20)); });
  assert.equal(flat(inner.props.style).opacity, 0, "less room than its width: not drawn");
  assert.equal(inner.props.accessibilityElementsHidden, true);
  await act(() => { (outer.props.onLayout as (e: unknown) => void)(layout(120, 20)); });
  const after = r!.root.findAll(n => typeof n.type !== "string" && typeof n.props.onLayout === "function" && n.props.testID !== "kit-whole-or-none")[0]!;
  assert.equal(flat(after.props.style).opacity, 1, "room for all of it: drawn");
});

test("the narrow-pane surfaces use the rule: Catch up's short label, Home's whole-or-none version, trailing controls at the end", async () => {
  const read = (f: string) => readFile(join(import.meta.dirname, "..", "client", f), "utf8");
  assert.match(await read("catch-up.tsx"), /shortTitle=\{plain \? undefined : MODE\.buttonShort\(count\)\}/);
  const home = await read("home.tsx");
  assert.match(home, /<WholeOrNone[^>]*><VersionMark/, "Home's version is drawn whole or not at all");
  assert.match(home, /title=\{NEW_NAME\} iconAlign="end"/, "Dispatch's icon sits at the end of its room");
  assert.match(home, /title="Open full" iconAlign="end"/);
  assert.match(await read("overseer-panel.tsx"), /iconAlign="end" title="Open full"/);
});
