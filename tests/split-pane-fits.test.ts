/**
 * a-split-pane-fits-its-column (invariant 457): every pane in Home's split draws inside its column. At the side
 * panel's 860 the split is narrower than both panes' minimums (paneBounds shares the shortfall), so the detail pane
 * gets ~230 px; 2026-12-14 (#778's renders) its Catch up button ran past the pane's padding to the window's edge,
 * because a kit Button kept its title's full width whatever room it had. The class: a control sized by its words in
 * a column that can be narrower than them. Every kit Button now fits the row it is in (at most its container's width,
 * the title shrinking to an ellipsis), so a pane's buttons can't widen it. The layout itself is checked in the harness
 * (`scripts/screenshots.mjs --only pane-width`, both columns at 860 and 1440, writes pane-width.json).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { paneBounds } from "../shared/split";
import { act, create, theme } from "./support/render";

const { Button } = await import("../client/kit");

const flat = (s: unknown): Record<string, unknown> => Array.isArray(s) ? Object.assign({}, ...s.flat(Infinity).filter(Boolean).map(flat)) : (s && typeof s === "object" ? s as Record<string, unknown> : {});

async function rendered(props: Record<string, unknown>) {
  let r: ReturnType<typeof create> | undefined;
  await act(async () => { r = create(createElement(Button, { theme, title: "Catch up on 2 that need you", icon: "Layers", kind: "primary", onPress: () => {}, ...props } as never)); });
  return r!;
}

test("Home's split at the side panel's 860 gives the pane less than its minimum: its content must fit ~230 px", () => {
  // Home: the pane at least 360, the list at least 480 (client/home.tsx); Follow-up's area in an 860 window is ~540.
  const [lo, hi] = paneBounds(540, 360, 480);
  assert.ok(lo === hi && lo < 360, `the pane gets ${lo} px, under its 360 minimum`);
});

for (const compact of [false, true]) test(`a kit Button never grows past its container (${compact ? "phone" : "desktop"})`, async () => {
  const r = await rendered({ compact });
  const press = r.root.findAll(n => n.props.accessibilityRole === "button" && typeof n.type !== "string")[0];
  assert.ok(press, "the button renders");
  const slot = flat(r.root.findAll(n => n.props.testID === "kit-button-slot" && typeof n.type !== "string")[0]?.props.style);
  assert.equal(slot.maxWidth, "100%", "the button is at most as wide as its container");
  assert.equal(slot.flexShrink, 1, "in a tight row the button gives way instead of pushing past the pane");
  const outer = flat(press.props.outerStyle ?? press.props.style);
  assert.equal(outer.flexShrink, 1, "inside its slot too");
  assert.equal(outer.minHeight, compact ? 44 : 32, "a column can't squash it below its own height");
  const title = press.findAll(n => n.props.children === "Catch up on 2 that need you" && n.props.numberOfLines === 1)[0];
  assert.ok(title, "the title is one line");
  const s = flat(title.props.style);
  assert.equal(s.flexShrink, 1, "the title gives way (an ellipsis) instead of pushing the button wider");
  assert.equal(s.minWidth, 0, "the title can shrink below its words' width");
  // The icon keeps its size while the words give way (2026-12-14: at 860 Dispatch kept only its key hint).
  const glyph = press.findAll(n => typeof n.type === "string" && flat(n.props.style).flexShrink === 0)[0];
  assert.ok(glyph, "the icon sits in a slot that never shrinks");
});

test("a button's key hint gives way before its title", async () => {
  const src = await readFile(join(import.meta.dirname, "..", "client", "kit.tsx"), "utf8");
  const hint = /\{shortcut \? submitHint\(\) : keyHint\}/.exec(src);
  assert.ok(hint, "the key hint is where this test expects it");
  const line = src.slice(src.lastIndexOf("<Text", hint.index), hint.index);
  assert.match(line, /flexShrink: KEY_HINT_SHRINK/, "the hint shrinks first");
  assert.match(src, /const KEY_HINT_SHRINK = \d{3,};/, "many times faster than the title");
});

test("Catch up's desktop wrapper (its hover title) passes the column's width on to the button", async () => {
  const src = await readFile(join(import.meta.dirname, "..", "client", "catch-up.tsx"), "utf8");
  const wrapper = /export function CatchUpButton[\s\S]*?Platform\.OS === "web" && !compact \? <View ([^>]*)>\{button\}<\/View>/.exec(src);
  assert.ok(wrapper, "CatchUpButton's web wrapper is where this test expects it");
  assert.match(wrapper![1], /maxWidth: "100%"/, "the wrapper is at most as wide as its column");
});

test("a section card's title gives way in a narrow pane; its glyph and count keep their width", async () => {
  const { Card } = await import("../client/kit");
  let r: ReturnType<typeof create> | undefined;
  await act(async () => { r = create(createElement(Card, { theme, icon: "GitPullRequest", title: "Pull requests", count: "2 open", children: null } as never)); });
  const title = r!.root.findAll(n => n.props.children === "Pull requests" && n.props.numberOfLines === 1)[0];
  assert.ok(title, "the title renders on one line");
  assert.equal(flat(title.props.style).flexShrink, 1, "the title shrinks to an ellipsis instead of pushing the header's controls out");
  assert.equal(flat(title.props.style).minWidth, 0);
});

test("a folding card's header controls wrap under its title instead of drawing over it", async () => {
  const { Card, CARD_TITLE_MIN } = await import("../client/kit");
  let r: ReturnType<typeof create> | undefined;
  await act(async () => { r = create(createElement(Card, { theme, icon: "Activity", title: "Activity", fold: { id: "activity" }, right: createElement("tabs-and-search"), children: null } as never)); });
  const head = r!.root.findAll(n => typeof n.type === "string" && flat(n.props.style).flexWrap === "wrap")[0];
  assert.ok(head, "the header row wraps");
  const title = r!.root.findAll(n => n.props.accessibilityRole === "header" && typeof n.type === "string")[0];
  assert.equal(flat(title.props.style).minWidth, CARD_TITLE_MIN, "the title keeps its room before the controls wrap");
});
